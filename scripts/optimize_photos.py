#!/usr/bin/env python3
"""Создаёт полноэкранные копии и миниатюры WebP из оригиналов."""

import argparse
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageOps

from photo_catalog import HEIF_SUFFIXES, ROOT, VARIANTS, fit_size, load_catalog

STATE = Path(__file__).with_name("photo-derivatives.json")
RECIPE = {"resampling": "LANCZOS", "method": 6, "variants": VARIANTS}


def is_ready(path, size):
    try:
        with Image.open(path) as image:
            if image.format != "WEBP" or image.size != size:
                return False
            image.load()
            return True
    except OSError:
        return False


def write_webp(image, path, size, quality, profile):
    path.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=path.parent) as temporary:
        output = Path(temporary) / path.name
        resized = image if image.size == size else image.resize(size, Image.Resampling.LANCZOS)
        resized.save(output, format="WEBP", quality=quality, method=RECIPE["method"],
                     icc_profile=profile)
        output.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("originals", type=Path, help="каталог с исходными фотографиями")
    args = parser.parse_args()
    catalog, _ = load_catalog()
    for photo in catalog["photos"]:
        source = args.originals / photo["filename"]
        if not source.is_file():
            parser.error(f"Нет исходного файла: {source}")
    if any(Path(photo["filename"]).suffix.lower() in HEIF_SUFFIXES for photo in catalog["photos"]):
        try:
            from pillow_heif import register_heif_opener
        except ImportError as error:
            raise SystemExit("Для обработки оригиналов HEIF установите Pillow-Heif.") from error
        register_heif_opener()

    recipe = json.loads(json.dumps(RECIPE))
    previous = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    known = previous.get("sources", {}) if previous.get("recipe") == recipe else {}
    sources = {}
    written = 0

    for photo in catalog["photos"]:
        with Image.open(args.originals / photo["filename"]) as source:
            width, height = photo["width"], photo["height"]
            orientation = source.getexif().get(274, 1)
            if source.size != (width, height) or orientation != photo.get("orientation", 1):
                raise ValueError(f"Проверьте размеры и ориентацию оригинала: {photo['filename']}")
            profile = source.info.get("icc_profile", b"")
            image = ImageOps.exif_transpose(source)
            mode = "RGBA" if "A" in image.getbands() or "transparency" in image.info else "RGB"
            if image.mode != mode:
                image = image.convert(mode)
            digest = hashlib.sha256(f"{image.mode}:{image.size}:".encode())
            digest.update(image.tobytes())
            digest.update(profile)
            fingerprint = digest.hexdigest()
            sources[photo["id"]] = fingerprint
            for key, (limit, quality) in VARIANTS.items():
                target = ROOT / photo[key]
                size = fit_size(image.size, limit)
                if known.get(photo["id"]) == fingerprint and is_ready(target, size):
                    continue
                write_webp(image, target, size, quality, profile)
                written += 1

    state = {"recipe": recipe, "sources": sources}
    if state != previous:
        STATE.write_text(json.dumps(state, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Оригиналов: {len(sources)}. Создано WebP: {written}. Пропущено: {2 * len(sources) - written}.")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Собирает статические файлы для GitHub Pages в отдельный каталог."""

import argparse
import json
from pathlib import Path
from shutil import copy2

from photo_catalog import ROOT, VARIANTS, load_catalog, validate_photo_places

SITE_FILES = (
    "index.html", "robots.txt", "css/main.css", "css/geography.css",
    "js/geography.mjs", "js/life-map.mjs", "js/map-labels.mjs", "js/map-projection.mjs", "maps/physical.svg",
    "js/main.js", "js/gallery.js", "js/photo-viewer.js",
    "content/album.json", "content/biography.json", "content/photos.json", "content/places.json",
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="новый каталог для сборки")
    args = parser.parse_args()
    catalog, _ = load_catalog()
    validate_photo_places(catalog["photos"])
    photos = {Path(photo[key]) for photo in catalog["photos"] for key in VARIANTS}
    files = {Path(path) for path in SITE_FILES} | photos

    album = json.loads((ROOT / "content/album.json").read_text(encoding="utf-8"))
    for section, key in (("home", "portrait"), ("greeting", "photo")):
        entry = (album.get(section) or {}).get(key) or {}
        if src := (entry.get("src") or "").strip():
            path = Path(src)
            if path not in photos and (path.parent != Path("images") or path.suffix != ".webp"):
                parser.error(f"Укажите копию WebP из photos/full, photos/thumbnails или images: {src}")
            files.add(path)

    for path in sorted(files):
        if not (ROOT / path).is_file() or (ROOT / path).is_symlink():
            parser.error(f"Нет файла для сборки: {path}")

    destination = args.destination
    destination.mkdir(parents=True)
    for path in sorted(files):
        target = destination / path
        target.parent.mkdir(parents=True, exist_ok=True)
        copy2(ROOT / path, target)
    print(f"Скопировано файлов для GitHub Pages — {len(files)}.")


if __name__ == "__main__":
    main()

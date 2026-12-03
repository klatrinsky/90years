"""Общие проверки каталога семейных фотографий."""

from datetime import date
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "content/photos.json"
ORIGINALS = ROOT / "photos/originals"
VARIANTS = {
    "full": (2400, 95),
    "thumbnail": (600, 85),
}
HEIF_SUFFIXES = {".heic", ".heif"}


def load_catalog():
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    photos = catalog["photos"]
    series = {group["id"]: group for group in catalog["series"]}
    by_id = {photo["id"]: photo for photo in photos}
    if len(by_id) != len(photos) or len(series) != len(catalog["series"]):
        raise ValueError("Идентификаторы снимков и серий должны быть уникальными.")
    if {photo["filename"] for photo in photos} != {file.name for file in ORIGINALS.iterdir()}:
        raise ValueError("Список исходных файлов в каталоге не совпадает со списком файлов на диске.")
    for photo in photos:
        filename = Path(photo["filename"])
        if filename.name != str(filename) or filename.suffix.lower() not in {
            ".png", ".jpg", ".jpeg", *HEIF_SUFFIXES
        }:
            raise ValueError(f"Недопустимое имя исходника: {filename}")
        expected = {
            "original": f"./photos/originals/{filename}",
            "full": f"./photos/full/{filename.stem}.webp",
            "thumbnail": f"./photos/thumbnails/{filename.stem}.webp",
        }
        if any(photo[key] != path for key, path in expected.items()):
            raise ValueError(f"Неверные пути к файлам снимка: {filename}")
        if photo["series"] is not None and photo["series"] not in series:
            raise ValueError(f"Неизвестная серия снимка: {filename}")
        for key in ("date", "inscriptionDate"):
            if value := photo.get(key):
                if date.fromisoformat(value).isoformat() != value:
                    raise ValueError(f"Укажите точную дату в формате ГГГГ-ММ-ДД: {filename}")
        if primary := photo.get("alternativeOf"):
            if primary not in by_id or by_id[primary].get("alternativeOf"):
                raise ValueError(f"Недопустимая ссылка на основную версию: {filename}")
    for key in ("original", *VARIANTS):
        if len({photo[key] for photo in photos}) != len(photos):
            raise ValueError(f"Пути в поле {key} должны быть уникальными.")
    return catalog, series


def fit_size(size, limit):
    width, height = size
    largest = max(size)
    if largest <= limit:
        return size
    # Округление до ближайшего пикселя, как и в разметке миниатюр.
    return tuple(max(1, (side * limit + largest // 2) // largest) for side in (width, height))

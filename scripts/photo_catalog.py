"""Общие проверки каталога семейных фотографий."""

from datetime import date
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "content/photos.json"
PLACES = ROOT / "content/places.json"
VARIANTS = {
    "full": (2400, 95),
    "thumbnail": (600, 85),
}
HEIF_SUFFIXES = {".heic", ".heif"}


def load_catalog():
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    photos = catalog["photos"]
    series = {group["id"]: group for group in catalog["series"]}
    if len({photo["id"] for photo in photos}) != len(photos) or len(series) != len(catalog["series"]):
        raise ValueError("Идентификаторы снимков и серий должны быть уникальными.")
    for photo in photos:
        filename = Path(photo["filename"])
        if filename.name != str(filename) or filename.suffix.lower() not in {
            ".png", ".jpg", ".jpeg", *HEIF_SUFFIXES
        }:
            raise ValueError(f"Недопустимое имя исходника: {filename}")
        expected = {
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
    for key in VARIANTS:
        if len({photo[key] for photo in photos}) != len(photos):
            raise ValueError(f"Пути в поле {key} должны быть уникальными.")
    return catalog, series


def validate_photo_places(photos):
    places = json.loads(PLACES.read_text(encoding="utf-8"))
    places_by_id = {}
    for place in places:
        place_id = place["id"]
        if not isinstance(place_id, str) or not place_id or place_id in places_by_id:
            raise ValueError(f"Недопустимый или повторяющийся идентификатор места: {place_id!r}")
        if place["confidence"] not in {"confirmed", "series", "context"}:
            raise ValueError(f"Неизвестная степень достоверности места: {place_id}")
        latitude, longitude = place["latitude"], place["longitude"]
        if (latitude, longitude) != (None, None) and (
            type(latitude) not in (int, float) or not -90 <= latitude <= 90
            or type(longitude) not in (int, float) or not -180 <= longitude <= 180
        ):
            raise ValueError(f"Укажите допустимую пару координат или два значения null: {place_id}")
        places_by_id[place_id] = place

    for photo in photos:
        place_id = photo["placeId"]
        if place_id is None:
            continue
        if not isinstance(place_id, str) or place_id not in places_by_id:
            raise ValueError(f"Неизвестное место снимка {photo['id']}: {place_id!r}")
        if places_by_id[place_id]["confidence"] == "context":
            raise ValueError(f"Место съёмки требует подтверждения: {photo['id']}")


def fit_size(size, limit):
    width, height = size
    largest = max(size)
    if largest <= limit:
        return size
    # Округление до ближайшего пикселя, как и в разметке миниатюр.
    return tuple(max(1, (side * limit + largest // 2) // largest) for side in (width, height))

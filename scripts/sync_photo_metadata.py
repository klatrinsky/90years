#!/usr/bin/env python3
"""Записывает и проверяет XMP без повторного сжатия изображений."""

import argparse
from pathlib import Path
import shutil
import struct
import subprocess
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET

from PIL import Image

from photo_catalog import HEIF_SUFFIXES, ROOT, load_catalog

NS = {
    "x": "adobe:ns:meta/",
    "rdf": "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
    "dc": "http://purl.org/dc/elements/1.1/",
    "photoshop": "http://ns.adobe.com/photoshop/1.0/",
    "Iptc4xmpCore": "http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/",
    "Iptc4xmpExt": "http://iptc.org/std/Iptc4xmpExt/2008-02-29/",
    "archive": "https://klatrinsky.github.io/90years/ns/photo-archive/1.0/",
}
for prefix, uri in NS.items():
    ET.register_namespace(prefix, uri)

ARCHIVE = "Семейный архив Дашкевича Вениамина Михайловича"


def name(key):
    prefix, local = key.split(":")
    return f"{{{NS[prefix]}}}{local}"


def fields(photo, group):
    years = photo.get("years", group.get("years"))
    period = None
    if years:
        first, last = years
        period = str(first) if first == last else f"{first}–{last}"
        if photo.get("approximate", group.get("approximate")):
            period = f"Около {period}"
    date = photo.get("date")
    return {
        "dc:title": ("Alt", photo.get("title") or photo["id"]),
        "dc:description": ("Alt", photo.get("description") or photo.get("caption")),
        "dc:coverage": (None, None if date else period),
        "dc:source": (None, ARCHIVE),
        "photoshop:DateCreated": (None, date),
        "Iptc4xmpCore:Location": (None, photo.get("location", group.get("location"))),
        "Iptc4xmpExt:PersonInImage": ("Bag", photo.get("people", group.get("people"))),
        "archive:Series": (None, group.get("title")),
        "archive:Inscription": (None, photo.get("inscription")),
        "archive:InscriptionDate": (None, photo.get("inscriptionDate")),
    }


def merge_packet(packet, values):
    root = ET.fromstring(packet) if packet else ET.Element(name("x:xmpmeta"))
    before = ET.tostring(root)
    rdf = root if root.tag == name("rdf:RDF") else root.find(name("rdf:RDF"))
    if rdf is None:
        rdf = ET.SubElement(root, name("rdf:RDF"))

    about = name("rdf:about")
    descriptions = [node for node in rdf.findall(name("rdf:Description"))
                    if not node.get(about) and not node.get(name("rdf:nodeID"))]
    for node in descriptions:
        for key in values:
            node.attrib.pop(name(key), None)
            for child in node.findall(name(key)):
                node.remove(child)

    description = descriptions[0] if descriptions else ET.SubElement(
        rdf, name("rdf:Description"), {about: ""}
    )
    for key, (kind, value) in values.items():
        if not value:
            continue
        field = ET.SubElement(description, name(key))
        if kind == "Alt":
            alt = ET.SubElement(field, name("rdf:Alt"))
            ET.SubElement(alt, name("rdf:li"), {
                "{http://www.w3.org/XML/1998/namespace}lang": "x-default"
            }).text = value
        elif kind == "Bag":
            bag = ET.SubElement(field, name("rdf:Bag"))
            for entry in value:
                ET.SubElement(bag, name("rdf:li")).text = entry
        else:
            field.text = value

    after = ET.tostring(root, encoding="utf-8").replace(b"\r", b"&#13;")
    return after, ET.tostring(root) == before


def exiv2(*arguments, input=None):
    return subprocess.run(
        ["exiv2", *arguments], input=input, stdout=subprocess.PIPE, check=True
    ).stdout


def webp_chunks(data):
    offset = 12
    while offset < len(data):
        kind, size = struct.unpack_from("<4sI", data, offset)
        end = offset + 8 + size
        padded_end = end + size % 2
        yield kind, data[offset:padded_end]
        offset = padded_end


def clean_webp(data):
    # Exiv2 может дополнительно записать поля XMP в EXIF при вставке пакета.
    chunks = [b"WEBP"]
    allowed = {b"VP8X", b"ICCP", b"ALPH", b"VP8 ", b"VP8L", b"XMP "}
    for kind, chunk in webp_chunks(data):
        if kind == b"VP8X":
            chunk = chunk[:8] + bytes([chunk[8] & ~0x08]) + chunk[9:]  # Флаг EXIF
        if kind in allowed:
            chunks.append(chunk)
    body = b"".join(chunks)
    return b"RIFF" + struct.pack("<I", len(body)) + body


def compressed_data(path):
    """Выделяет сжатые данные и параметры кодирования, исключая метаданные."""
    data = path.read_bytes()
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        offset = 8
        chunks = []
        while offset < len(data):
            size, kind = struct.unpack_from(">I4s", data, offset)
            end = offset + size + 12
            if kind in {b"IHDR", b"PLTE", b"tRNS", b"IDAT"}:
                chunks.append(data[offset:end])
            offset = end
        return chunks
    if data.startswith(b"\xff\xd8"):
        offset = 2
        segments = []
        while data[offset:offset + 1] == b"\xff":
            start = offset
            while data[offset] == 255:
                offset += 1
            marker = data[offset]
            if marker == 0xDA:
                return segments + [data[start:]]
            size = int.from_bytes(data[offset + 1:offset + 3], "big")
            offset += size + 1
            if marker not in range(0xE0, 0xF0) and marker != 0xFE:
                segments.append(data[start:offset])
    if data.startswith(b"RIFF") and data[8:12] == b"WEBP":
        return [chunk for kind, chunk in webp_chunks(data)
                if kind in {b"VP8 ", b"VP8L", b"ALPH", b"ICCP"}]
    raise ValueError(f"Не удалось прочитать данные изображения: {path.name}")


def verify_unchanged(path, updated):
    if compressed_data(path) != compressed_data(updated):
        raise ValueError(f"Изменилась сжатая часть изображения: {path.name}")
    with Image.open(path) as old, Image.open(updated) as new:
        if (old.size != new.size or old.mode != new.mode
                or old.getexif().get(274) != new.getexif().get(274)
                or old.info.get("icc_profile") != new.info.get("icc_profile")
                or old.tobytes() != new.tobytes()):
            raise ValueError(f"Изменились пиксели, ориентация или цветовой профиль: {path.name}")


def sync(path, values, check):
    original_packet = exiv2("-pX", str(path))
    webp = path.suffix == ".webp"
    if webp:
        # В публикуемую копию попадают только поля, описанные в каталоге.
        packet, _ = merge_packet(b"", values)
        before = path.read_bytes()
        matches = original_packet == packet and before == clean_webp(before)
    else:
        packet, matches = merge_packet(original_packet, values)

    if matches:
        with Image.open(path) as image:
            image.load()
        return False
    if check:
        raise ValueError(f"Метаданные расходятся с каталогом: {path.name}")
    with TemporaryDirectory(dir=path.parent) as temp:
        updated = Path(temp) / path.name
        shutil.copy2(path, updated)
        exiv2("-iX-", str(updated), input=packet)
        if webp:
            updated.write_bytes(clean_webp(updated.read_bytes()))
        if exiv2("-pX", str(updated)) != packet:
            raise ValueError(f"Не удалось проверить записанные поля XMP: {path.name}")
        verify_unchanged(path, updated)
        updated.replace(path)
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="проверить XMP без записи")
    args = parser.parse_args()
    if not shutil.which("exiv2"):
        parser.error("Установите Exiv2 с поддержкой записи XMP в PNG, JPEG и WebP.")
    catalog, series = load_catalog()
    changes = 0
    skipped = 0
    for photo in catalog["photos"]:
        values = fields(photo, series.get(photo["series"], {}))
        original = ROOT / photo["original"]
        if original.suffix.lower() in HEIF_SUFFIXES:
            # Exiv2 не поддерживает запись XMP в оригиналы HEIF.
            skipped += 1
        else:
            changes += sync(original, values, args.check)
        changes += sync(ROOT / photo["full"], values, args.check)
    print(f"Проверено файлов: {2 * len(catalog['photos']) - skipped}. Обновлено: {changes}. "
          f"Пропущено оригиналов HEIF: {skipped}.")


if __name__ == "__main__":
    main()

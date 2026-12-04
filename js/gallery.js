const archiveDateFormat = new Intl.DateTimeFormat("ru-RU", {
  dateStyle: "long",
  timeZone: "UTC",
});
const archiveFilenameOrder = new Intl.Collator("ru", { numeric: true });

function formatPeriod(years, approximate) {
  if (!years) return "";
  const [first, last] = years;
  const period = first === last ? String(first) : `${first}–${last}`;
  return approximate ? `Около ${period}` : period;
}

function photoDate(photo, series) {
  if (photo.date) return archiveDateFormat.format(new Date(photo.date));
  return formatPeriod(photo.years ?? series?.years, photo.approximate ?? series?.approximate);
}

function collectGalleryGroups(photos, series, placesById) {
  const groups = new Map();
  for (const photo of photos) {
    const source = series.get(photo.series);
    const confirmed = source && !source.provisional && !photo.seriesUnconfirmed;
    const years = source && !photo.seriesUnconfirmed ? source.years : photo.years;
    const approximate = source && !photo.seriesUnconfirmed ? source.approximate : photo.approximate;
    const key = source && !photo.seriesUnconfirmed ? source.id : `period:${years?.join("-")}:${Boolean(approximate)}`;
    if (!groups.has(key)) {
      groups.set(key, {
        title: confirmed ? source.title : years ? "Снимки этого периода" : "Снимки без датировки",
        location: confirmed ? source.location : null,
        years,
        approximate,
        photos: [],
      });
    }
    groups.get(key).photos.push({
      ...photo,
      displayDate: photoDate(photo, source),
      placeName: placesById.get(photo.placeId)?.name,
    });
  }

  return Array.from(groups.values()).sort((a, b) => {
    const [firstA, lastA] = a.years ?? [Infinity, Infinity];
    const [firstB, lastB] = b.years ?? [Infinity, Infinity];
    return firstA - firstB || lastA - lastB || archiveFilenameOrder.compare(a.title, b.title);
  }).map((group) => {
    group.photos.sort((a, b) => archiveFilenameOrder.compare(a.filename, b.filename));
    return group;
  });
}

function galleryPhoto(photo, index, openPhoto, label = `Открыть фотографию ${index + 1}`) {
  const frame = element("figure", { className: "photo" });
  const button = element("button", { className: "photo-open" });
  button.type = "button";
  button.setAttribute("aria-haspopup", "dialog");
  button.setAttribute("aria-label", label);
  button.addEventListener("click", () => openPhoto(index, button));

  const rotated = photo.orientation >= 5 && photo.orientation <= 8;
  const [width, height] = rotated ? [photo.height, photo.width] : [photo.width, photo.height];
  const scale = Math.min(1, 600 / Math.max(width, height));
  const image = element("img");
  image.width = Math.max(1, Math.round(width * scale));
  image.height = Math.max(1, Math.round(height * scale));
  image.alt = "";
  image.loading = "lazy";
  image.decoding = "async";
  image.src = photo.thumbnail;
  button.append(image);
  frame.append(button);
  if (photo.caption || photo.title) {
    frame.append(element("figcaption", { text: photo.caption || photo.title }));
  }
  return frame;
}

function galleryHeading(group) {
  const period = element("section", { className: "gallery-group" });
  period.append(element("h3", { text: group.title }));
  const titleYears = group.title.match(/\d{4}/g) ?? [];
  const details = [];
  if (group.years && (group.approximate || !group.years.every((year) => titleYears.includes(String(year))))) {
    details.push(formatPeriod(group.years, group.approximate));
  }
  const shortLocation = group.location?.split(",")[0].toLocaleLowerCase("ru");
  if (shortLocation && !group.title.toLocaleLowerCase("ru").includes(shortLocation)) {
    details.push(group.location);
  }
  if (details.length) {
    period.append(element("p", { className: "gallery-period", text: details.join(" · ") }));
  }
  return period;
}

function renderPhotoCatalog({ photos, series, subject }, gallery, home, placesById, showOnMap) {
  home.replaceChildren(
    element("p", { className: "person-name", text: subject.name }),
    element("p", { className: "birth-date", text: archiveDateFormat.format(new Date(subject.birthDate)) }),
  );

  const seriesById = new Map(series.map((group) => [group.id, group]));
  const groups = collectGalleryGroups(photos, seriesById, placesById);
  const albumPhotos = groups.flatMap((group) => group.photos);
  if (!groups.length) {
    gallery.textContent = "Фотографии появятся здесь.";
    return { photos: albumPhotos, seriesById };
  }

  const openPhoto = createPhotoViewer(albumPhotos, showOnMap);
  let index = 0;
  const album = document.createDocumentFragment();
  for (const group of groups) {
    const period = galleryHeading(group);
    const grid = element("div", { className: "gallery-grid" });
    for (const photo of group.photos) {
      const frame = galleryPhoto(photo, index++, openPhoto);
      if (photo.placeName) {
        const location = element("div", { className: "photo-location" });
        const mapButton = element("button", { className: "photo-map-button", text: "Показать на карте" });
        mapButton.type = "button";
        mapButton.onclick = () => showOnMap(photo);
        location.append(element("p", { text: `Место съёмки — ${photo.placeName}` }), mapButton);
        frame.append(location);
      }
      grid.append(frame);
    }
    period.append(grid);
    album.append(period);
  }
  gallery.replaceChildren(album);
  return { photos: albumPhotos, seriesById, openPhoto };
}

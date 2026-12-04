import { createLifeMap } from "./life-map.mjs";

function button(text, label) {
  const node = element("button", { text, className: "geography-button" });
  node.type = "button";
  if (label) node.setAttribute("aria-label", label);
  return node;
}

function photoOrder({ photo, series }) {
  const [first, last] = photo.years ?? series?.years ?? [];
  return [photo.date ?? (first ? String(first) : "\uFFFF"), last ?? Infinity];
}

function placePhotos({ photos, seriesById }) {
  const groups = new Map();
  photos.forEach((photo, index) => {
    if (!photo.placeId) return;
    if (!groups.has(photo.placeId)) groups.set(photo.placeId, []);
    const series = photo.seriesUnconfirmed ? null : seriesById.get(photo.series);
    groups.get(photo.placeId).push({ photo, index, series });
  });
  for (const group of groups.values()) {
    group.sort((a, b) => {
      const [dateA, lastA] = photoOrder(a);
      const [dateB, lastB] = photoOrder(b);
      return dateA.localeCompare(dateB) || lastA - lastB ||
        archiveFilenameOrder.compare(a.photo.filename, b.photo.filename);
    });
  }
  return groups;
}

export function renderGeography(places, archive, target) {
  const figure = element("figure", { className: "geography-map" });
  const toolbar = element("div", { className: "geography-toolbar" });
  const controls = {
    larger: button("+", "Увеличить карту"),
    smaller: button("−", "Уменьшить карту"),
    reset: button("Исходный масштаб"),
    gestures: button("Жесты на карте"),
  };
  controls.gestures.setAttribute("aria-pressed", "false");
  toolbar.append(...Object.values(controls));
  const help = element("p", {
    className: "map-help",
    text: "Перемещение — мышью или стрелками. Масштаб — клавишами + и −, сброс — Home. Включите жесты для сдвига одним пальцем и масштабирования двумя.",
  });
  help.id = "map-help";
  const stage = element("div", { className: "map-stage" });
  const caption = element("figcaption", { className: "map-caption" });
  const legend = element("ul", { className: "map-legend" });
  legend.setAttribute("aria-label", "Условные обозначения");
  for (const [style, text] of [
    ["legend-dot", "Место съёмки указано в архиве"],
    ["legend-dot context", "Место связано с биографией"],
  ]) {
    const item = element("li");
    const dot = element("span", { className: style });
    dot.setAttribute("aria-hidden", "true");
    item.append(dot, text);
    legend.append(item);
  }
  caption.append(legend, element("span", { className: "map-credit", text: "Основа карты · Natural Earth" }));
  figure.append(toolbar, help, stage, caption);

  const placesById = new Map(places.map((place) => [place.id, place]));
  const photosByPlace = placePhotos(archive);
  const list = element("ul", { className: "place-list" });
  list.setAttribute("role", "list");
  const listButtons = new Map();
  const card = element("section", { className: "place-card" });
  card.id = "place-card";
  card.hidden = true;
  card.setAttribute("aria-labelledby", "place-title");

  function select(id, photoId) {
    const place = placesById.get(id);
    const photos = photosByPlace.get(id) ?? [];
    const title = element("h3", { text: place.name });
    title.id = "place-title";
    title.tabIndex = -1;
    card.replaceChildren(title);
    if (place.modernName) {
      card.append(element("p", { className: "place-modern", text: `Современное название — ${place.modernName}` }));
    }
    card.append(element("p", { text: place.description }));
    card.append(element("p", { className: "place-count", text: `Связанных фотографий — ${photos.length}` }));
    if (photos.length) {
      const grid = element("div", { className: "place-photos" });
      photos.forEach(({ photo, index, series }, position) => {
        const details = [photo.title || photo.caption, photoDate(photo, series)].filter(Boolean);
        const label = [`Открыть фотографию ${position + 1} из ${photos.length}`, ...details].join(". ");
        const frame = galleryPhoto(photo, index, archive.openPhoto, label);
        if (photo.id === photoId) {
          frame.classList.add("place-photo-selected");
          frame.querySelector(".photo-open").setAttribute("aria-current", "true");
          frame.prepend(element("p", { className: "place-photo-note", text: "Выбранная фотография" }));
        }
        grid.append(frame);
      });
      card.append(grid);
    } else {
      card.append(element("p", { text: "Место связано с биографией. Фотографии пока не атрибутированы" }));
    }
    for (const [key, node] of listButtons) node.setAttribute("aria-pressed", String(id === key));
    markSelected(id, Boolean(photoId));
    card.hidden = false;
    if (photoId) {
      if (location.hash !== "#geography") history.pushState(null, "", "#geography");
      const heading = document.querySelector("#geography");
      heading.focus({ preventScroll: true });
      heading.scrollIntoView();
    } else {
      title.focus({ preventScroll: true });
      title.scrollIntoView({ block: "nearest" });
    }
  }

  for (const place of places) {
    const item = element("li");
    const name = place.modernName ? `${place.name} (${place.modernName})` : place.name;
    const choose = button(name);
    choose.setAttribute("aria-controls", card.id);
    choose.setAttribute("aria-pressed", "false");
    choose.onclick = () => select(place.id);
    listButtons.set(place.id, choose);
    item.append(choose);
    list.append(item);
  }
  const listTitle = element("h3", { text: "Населённые пункты" });
  target.replaceChildren(figure, listTitle, list, card);
  const markSelected = createLifeMap(places, select, stage, controls);
  return select;
}

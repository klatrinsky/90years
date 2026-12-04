import { mapFrame, project } from "../../js/map-projection.mjs";

import { placeLabels, setAttributes, svgElement } from "../../js/map-labels.mjs";

const map = document.querySelector(".map");
const base = document.querySelector("#map-base");
const leaders = document.querySelector("#map-leaders");
const points = document.querySelector("#map-points");
const labels = document.querySelector("#map-labels");
const description = document.querySelector("#map-description");
const status = document.querySelector("#map-status");
const { width, height } = mapFrame;
map.setAttribute("viewBox", `0 0 ${width} ${height}`);
setAttributes(base, { width, height });

function createMarker({ id, name, modernName, confidence, x, y }) {
  const context = confidence === "context";
  const dot = svgElement("circle", points, { cx: x, cy: y, "data-place": id });
  dot.classList.toggle("context", context);
  svgElement("title", dot, {}).textContent = modernName ? `${name} (ныне ${modernName})` : name;
  const label = svgElement("text", labels, {});
  label.textContent = name;
  const leader = svgElement("line", leaders, {});
  return { name, x, y, dot, label, leader };
}

async function loadMap() {
  const response = await fetch("../../content/places.json");
  if (!response.ok) throw new Error(`Справочник мест недоступен (HTTP ${response.status})`);
  const places = await response.json();
  const markers = [];
  const outside = [];
  for (const place of places) {
    if (place.latitude === null || place.longitude === null) continue;
    const [x, y] = project(place.longitude, place.latitude);
    if (x < 0 || x > width || y < 0 || y > height) {
      outside.push(place.name);
      continue;
    }
    markers.push(createMarker({ ...place, x, y }));
  }
  const names = markers.map(({ name }) => name).join(", ");
  if (names) description.textContent += ` На карте отмечены ${names}.`;

  new ResizeObserver(([entry]) => {
    if (!entry.contentRect.width) return;
    const missing = placeLabels(markers, width / entry.contentRect.width, { x: 0, y: 0, width, height });
    status.textContent = [
      outside.length ? `За пределами карты: ${outside.join(", ")}.` : "",
      missing.length ? `Подписи, для которых не хватило места: ${missing.join(", ")}.` : "",
    ].filter(Boolean).join(" ");
    status.hidden = !status.textContent;
  }).observe(map);
}

loadMap().catch((error) => {
  status.textContent = "Не удалось загрузить места из семейного архива.";
  status.hidden = false;
  console.error(error);
});

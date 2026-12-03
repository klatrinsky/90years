import { mapFrame, project } from "../../js/map-projection.mjs";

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

function setAttributes(element, attributes) {
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
}

function svgElement(name, parent, attributes) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  setAttributes(element, attributes);
  parent.append(element);
  return element;
}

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

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x
    && a.y < b.y + b.height && a.y + a.height > b.y;
}

function placeLabels(markers, unitsPerPixel) {
  const px = (value) => value * unitsPerPixel;
  const fontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const radius = px(Math.min(3.5, width / unitsPerPixel / 140));
  const padding = px(3);
  const occupied = markers.map(({ x, y }) => ({
    x: x - radius - padding,
    y: y - radius - padding,
    width: 2 * (radius + padding),
    height: 2 * (radius + padding),
  }));
  const missing = [];

  for (const { name, x, y, dot, label, leader } of markers) {
    setAttributes(dot, { r: radius, "stroke-width": px(1.15) });
    label.removeAttribute("visibility");
    setAttributes(label, { x: 0, y: 0, "font-size": px(fontSize), "stroke-width": px(2.5) });
    const text = label.getBBox();
    const gap = px(11);
    const offsets = [0, -text.height * 0.75, text.height * 0.75];
    const positions = offsets.flatMap((dy) => [1, -1].map((side) => ({
      x: (side === 1 ? x + gap : x - gap - text.width) - padding,
      y: y + dy - text.height / 2 - padding,
      width: text.width + 2 * padding,
      height: text.height + 2 * padding,
      side,
    })));
    const position = positions.find((box) => box.x >= padding && box.y >= padding
      && box.x + box.width <= width - padding && box.y + box.height <= height - padding
      && !occupied.some((other) => overlaps(box, other)));

    if (!position) {
      label.setAttribute("visibility", "hidden");
      leader.setAttribute("visibility", "hidden");
      missing.push(name);
      continue;
    }

    occupied.push(position);
    setAttributes(label, { x: position.x + padding - text.x, y: position.y + padding - text.y });
    leader.removeAttribute("visibility");
    setAttributes(leader, {
      x1: x,
      y1: y,
      x2: position.side === 1 ? position.x : position.x + position.width,
      y2: position.y + position.height / 2,
      "stroke-width": px(0.85),
    });
  }
  return missing;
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
    const missing = placeLabels(markers, width / entry.contentRect.width);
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

import { mapFrame, project } from "./map-projection.mjs";
import { placeLabels, setAttributes, svgElement } from "./map-labels.mjs";

const { width, height } = mapFrame;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function createLifeMap(places, select, target, controls) {
  const view = { x: 0, y: 0, width, height };
  let scale = 1;
  let centeredMarker;
  const map = svgElement("svg", target, {
    class: "life-map", width, height, tabindex: 0, role: "group",
    "aria-label": "Карта Восточной Европы и Прикаспия", "aria-describedby": "map-help",
  });
  svgElement("image", map, { href: "./maps/physical.svg", width, height });
  const leaders = svgElement("g", map, { class: "map-leaders", "aria-hidden": "true" });
  const points = svgElement("g", map, {});
  const markers = [];
  for (const place of places) {
    if (place.latitude === null || place.longitude === null) continue;
    const [x, y] = project(place.longitude, place.latitude);
    if (x < 0 || x > width || y < 0 || y > height) continue;

    const marker = svgElement("g", points, {
      class: "map-marker", tabindex: 0, role: "button", "data-place": place.id,
      "aria-label": place.name, "aria-pressed": "false",
    });
    if (place.confidence === "context") marker.classList.add("context");
    const dot = svgElement("circle", marker, { cx: x, cy: y, "aria-hidden": "true" });
    const hit = svgElement("rect", marker, { class: "map-label-hit", "aria-hidden": "true" });
    const label = svgElement("text", marker, { "aria-hidden": "true" });
    label.textContent = place.name;
    const leader = svgElement("line", leaders, {});
    markers.push({ ...place, x, y, marker, dot, hit, label, leader });
  }

  function draw() {
    // У крайних меток центрирование может вывести часть окна за рамку основы.
    const extraX = centeredMarker ? centeredMarker.x - view.width / 2 : 0;
    const extraY = centeredMarker ? centeredMarker.y - view.height / 2 : 0;
    view.x = clamp(view.x, Math.min(0, extraX), Math.max(width - view.width, extraX));
    view.y = clamp(view.y, Math.min(0, extraY), Math.max(height - view.height, extraY));
    map.setAttribute("viewBox", `${view.x} ${view.y} ${view.width} ${view.height}`);
    const visible = markers.filter(({ x, y, marker, leader }) => {
      const shown = x >= view.x && x <= view.x + view.width && y >= view.y && y <= view.y + view.height;
      marker.toggleAttribute("hidden", !shown);
      leader.toggleAttribute("hidden", !shown);
      return shown;
    });
    if (map.clientWidth) placeLabels(visible, view.width / map.clientWidth, view);
    controls.smaller.setAttribute("aria-disabled", String(scale === 1));
    controls.larger.setAttribute("aria-disabled", String(scale === 5));
  }

  function relativePoint(clientX, clientY) {
    const rect = map.getBoundingClientRect();
    return { x: (clientX - rect.left) / rect.width, y: (clientY - rect.top) / rect.height };
  }

  function zoom(next, from = { x: 0.5, y: 0.5 }, to = from) {
    const x = view.x + from.x * view.width;
    const y = view.y + from.y * view.height;
    scale = clamp(next, 1, 5);
    if (scale === 1) centeredMarker = null;
    view.width = width / scale;
    view.height = height / scale;
    view.x = x - to.x * view.width;
    view.y = y - to.y * view.height;
    draw();
  }

  controls.larger.onclick = () => zoom(scale * 1.5);
  controls.smaller.onclick = () => zoom(scale / 1.5);
  controls.reset.onclick = () => zoom(1);
  controls.gestures.onclick = () => {
    const enabled = map.classList.toggle("map-gestures");
    controls.gestures.setAttribute("aria-pressed", String(enabled));
  };
  map.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const id = event.target.closest("[data-place]")?.dataset.place;
    const direction = directions[event.key];
    if (id && (event.key === " " || event.key === "Enter")) {
      select(id);
    } else if (direction) {
      view.x += direction[0] * view.width / 8;
      view.y += direction[1] * view.height / 8;
      draw();
      if (event.target.hasAttribute("hidden")) map.focus({ preventScroll: true });
    } else if (event.key === "+" || event.key === "=") controls.larger.click();
    else if (event.key === "-") controls.smaller.click();
    else if (event.key === "Home") controls.reset.click();
    else return;
    event.preventDefault();
  });

  // При обычном свайпе браузер прокручивает страницу. Захватываем указатели после начала жеста.
  const pointers = new Map();
  let dragged = false;
  function gesture() {
    const [a, b] = pointers.values();
    return b ? {
      center: relativePoint((a.x + b.x) / 2, (a.y + b.y) / 2),
      distance: Math.hypot(a.x - b.x, a.y - b.y),
    } : { center: relativePoint(a.x, a.y), distance: 0 };
  }

  map.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointers.size === 2) return;
    if (!pointers.size) dragged = false;
    if (event.pointerType === "touch" && !map.classList.contains("map-gestures")) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  });
  map.addEventListener("pointermove", (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    if (!dragged && pointers.size === 1 &&
        Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 5) return;
    if (pointers.size === 1 && scale === 1) return;
    const before = gesture();
    dragged = true;
    for (const id of pointers.keys()) map.setPointerCapture(id);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const after = gesture();
    zoom(before.distance ? scale * after.distance / before.distance : scale, before.center, after.center);
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture", "pointerleave"]) {
    map.addEventListener(name, (event) => {
      if (name !== "pointerleave" || !map.hasPointerCapture(event.pointerId)) pointers.delete(event.pointerId);
    });
  }

  map.addEventListener("click", (event) => {
    if (dragged) return;
    const id = event.target.closest("[data-place]")?.dataset.place;
    if (id && event.target.localName !== "circle") {
      select(id);
      return;
    }
    const position = relativePoint(event.clientX, event.clientY);
    const x = view.x + position.x * view.width;
    const y = view.y + position.y * view.height;
    let limit = 16 * view.width / map.clientWidth;
    let nearest;
    for (const point of markers) {
      if (point.marker.hasAttribute("hidden")) continue;
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance < limit) {
        nearest = point.id;
        limit = distance;
      }
    }
    if (nearest) select(nearest);
  });

  draw();
  new ResizeObserver(draw).observe(map);
  return (id, center) => {
    for (const point of markers) point.marker.setAttribute("aria-pressed", String(point.id === id));
    if (!center) return;
    centeredMarker = markers.find((point) => point.id === id);
    if (!centeredMarker) {
      zoom(1);
      return;
    }
    const { x, y } = centeredMarker;
    // У края используем больший масштаб, чтобы оставить в поле зрения больше основы.
    const edge = Math.min(x / width, 1 - x / width, y / height, 1 - y / height);
    zoom(Math.max(3, 0.5 / edge), {
      x: (x - view.x) / view.width,
      y: (y - view.y) / view.height,
    }, { x: 0.5, y: 0.5 });
  };
}

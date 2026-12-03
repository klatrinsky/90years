import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { mapFrame, project } from "../js/map-projection.mjs";

const sourceDirectory = process.argv[2];
if (!sourceDirectory) {
  console.error("Укажите каталог со слоями GeoJSON Natural Earth.");
  process.exit(1);
}

const { width, height } = mapFrame;
const tolerance = 0.3;
const geographicBounds = [0, 25, 80, 75];
const frameBounds = [-1, -1, width + 1, height + 1];

function edges([left, top, right, bottom]) {
  return [
    { axis: 0, limit: left, direction: 1 },
    { axis: 0, limit: right, direction: -1 },
    { axis: 1, limit: top, direction: 1 },
    { axis: 1, limit: bottom, direction: -1 },
  ];
}

function inside(point, { axis, limit, direction }) {
  return (point[axis] - limit) * direction >= 0;
}

function intersection(start, end, { axis, limit }) {
  const ratio = (limit - start[axis]) / (end[axis] - start[axis]);
  const other = 1 - axis;
  const point = [];
  point[axis] = limit;
  point[other] = start[other] + (end[other] - start[other]) * ratio;
  return point;
}

function clipRing(points, bounds) {
  // Последняя точка GeoJSON совпадает с первой. Контур SVG замыкается через Z.
  return edges(bounds).reduce((ring, edge) => {
    const result = [];
    let previous = ring.at(-1);
    for (const point of ring) {
      const currentInside = inside(point, edge);
      if (inside(previous, edge) !== currentInside) {
        result.push(intersection(previous, point, edge));
      }
      if (currentInside) result.push(point);
      previous = point;
    }
    return result;
  }, points);
}

function clipLines(lines, bounds) {
  return edges(bounds).reduce((segments, edge) => segments.flatMap((line) => {
    const result = [];
    let part = [];
    let previous = line[0];
    if (inside(previous, edge)) part.push(previous);
    for (const point of line.slice(1)) {
      const currentInside = inside(point, edge);
      if (inside(previous, edge) !== currentInside) {
        part.push(intersection(previous, point, edge));
      }
      if (currentInside) {
        part.push(point);
      } else {
        if (part.length > 1) result.push(part);
        part = [];
      }
      previous = point;
    }
    if (part.length > 1) result.push(part);
    return result;
  }), lines);
}

function distanceSquared(point, start, end) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const lengthSquared = dx * dx + dy * dy;
  const fraction = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
    ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared));
  return (point[0] - start[0] - fraction * dx) ** 2 + (point[1] - start[1] - fraction * dy) ** 2;
}

function simplify(points) {
  const last = points.length - 1;
  let furthest = 0;
  let maxDistance = tolerance ** 2;
  for (let index = 1; index < last; index++) {
    const distance = distanceSquared(points[index], points[0], points[last]);
    if (distance > maxDistance) {
      maxDistance = distance;
      furthest = index;
    }
  }
  if (!furthest) return [points[0], points[last]];
  return [...simplify(points.slice(0, furthest + 1)).slice(0, -1), ...simplify(points.slice(furthest))];
}

function path(points, closed = false) {
  if (points.length < (closed ? 3 : 2)) return "";
  const simplified = simplify(closed ? [...points, points[0]] : points);
  const vertices = closed ? simplified.slice(0, -1) : simplified;
  if (vertices.length < (closed ? 3 : 2)) return "";
  const pairs = vertices.map((point) => point.map((coordinate) => Math.round(coordinate * 10) / 10).join(" "));
  return `M${pairs.join(" ")}${closed ? "Z" : ""}`;
}

function polygonPaths({ type, coordinates }) {
  const polygons = type === "Polygon" ? [coordinates] : coordinates;
  return polygons.map(([outer, ...holes]) => {
    const ringPath = (ring) => path(clipRing(
      clipRing(ring.slice(0, -1), geographicBounds).map(([longitude, latitude]) => project(longitude, latitude)),
      frameBounds,
    ), true);
    const exterior = ringPath(outer);
    return exterior ? exterior + holes.map(ringPath).join("") : "";
  }).join("");
}

function linePaths(lines) {
  const projected = clipLines(lines, geographicBounds)
    .map((line) => line.map(([longitude, latitude]) => project(longitude, latitude)));
  return clipLines(projected, frameBounds).map((line) => path(line)).join("");
}

async function loadLayer(name) {
  return JSON.parse(await readFile(join(sourceDirectory, `ne_50m_${name}.geojson`), "utf8")).features;
}

const [land, coastline, lakes, rivers] = await Promise.all(
  ["land", "coastline", "lakes", "rivers_lake_centerlines"].map(loadLayer),
);
const graticule = [];
for (let meridian = 10; meridian <= 70; meridian += 10) {
  graticule.push(Array.from({ length: 51 }, (_, index) => [meridian, 25 + index]));
}
for (let parallel = 30; parallel <= 70; parallel += 10) {
  graticule.push(Array.from({ length: 81 }, (_, index) => [index, parallel]));
}

const linesOf = (features) => features.flatMap(({ geometry }) => (
  geometry.type === "LineString" ? [geometry.coordinates] : geometry.coordinates
));
const regionalRivers = new Set(["Daugava", "Dniester", "Don", "Neva", "Vistula"]);
const majorRivers = rivers.filter(({ properties }) => properties.featurecla === "River" && (
  properties.scalerank <= 4 || regionalRivers.has(properties.name)
));
const layer = (id, style, data) => `  <path id="${id}" ${style} d="${data}"/>`;
const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">`,
  "  <title>Физическая карта Восточной Европы и Прикаспия</title>",
  "  <desc>Суша, береговые линии и водоёмы по данным Natural Earth 1:50 000 000, выпуск v5.1.2. Проекция Ламберта.</desc>",
  `  <path fill="#cedbdb" d="M0 0H${width}V${height}H0Z"/>`,
  layer("land", 'fill="#f4ead8" fill-rule="evenodd"', land.map(({ geometry }) => polygonPaths(geometry)).join("")),
  layer("graticule", 'fill="none" stroke="#674d3b" stroke-opacity=".22" stroke-width=".75"', linePaths(graticule)),
  layer("rivers", 'fill="none" stroke="#6b8993" stroke-width="1.15" stroke-linecap="round"', linePaths(linesOf(majorRivers))),
  layer("lakes", 'fill="#cedbdb" fill-rule="evenodd" stroke="#74868a" stroke-width=".85"', lakes.map(({ geometry }) => polygonPaths(geometry)).join("")),
  layer("coastline", 'fill="none" stroke="#74868a" stroke-width="1.15" stroke-linejoin="round"', linePaths(linesOf(coastline))),
  "</svg>",
  "",
].join("\n");

await writeFile(new URL("../maps/physical.svg", import.meta.url), svg);
console.log(`Создана карта SVG: ${Buffer.byteLength(svg)} байт.`);

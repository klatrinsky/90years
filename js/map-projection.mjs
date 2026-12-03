// Сферическая равноугольная коническая проекция Ламберта.
const radians = Math.PI / 180;
const standardSouth = 42 * radians;
const standardNorth = 56 * radians;
const originLatitude = 50 * radians;
const originLongitude = 38 * radians;
const tangent = (latitude) => Math.tan(Math.PI / 4 + latitude / 2);
const cone = Math.log(Math.cos(standardSouth) / Math.cos(standardNorth))
  / Math.log(tangent(standardNorth) / tangent(standardSouth));
const factor = Math.cos(standardSouth) * tangent(standardSouth) ** cone / cone;
const radius = (latitude) => factor / tangent(latitude) ** cone;
const originRadius = radius(originLatitude);

export const mapFrame = Object.freeze({ width: 1080, height: 800 });

export function project(longitude, latitude) {
  const angle = cone * (longitude * radians - originLongitude);
  const distance = radius(latitude * radians);
  // 6371 км × 0,32 единицы SVG/км.
  const scale = 6371 * 0.32;
  return [
    mapFrame.width / 2 + scale * distance * Math.sin(angle),
    367 + scale * (distance * Math.cos(angle) - originRadius),
  ];
}

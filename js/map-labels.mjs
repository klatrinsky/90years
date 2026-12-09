export function setAttributes(element, attributes) {
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
}

export function svgElement(name, parent, attributes) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  setAttributes(element, attributes);
  parent.append(element);
  return element;
}

function overlaps(a, b) {
  return a.x < b.x + b.width && a.x + a.width > b.x
    && a.y < b.y + b.height && a.y + a.height > b.y;
}

export function placeLabels(markers, unitsPerPixel, { x: left, y: top, width, height }) {
  const px = (value) => value * unitsPerPixel;
  const rootFontSize = parseFloat(getComputedStyle(document.documentElement).fontSize);
  // На узком экране уменьшаем кегль, чтобы все подписи помещались без длинных выносок.
  const fontSize = Math.min(rootFontSize,
    unitsPerPixel > 3.7 ? 14 : unitsPerPixel > 2 ? 15 : rootFontSize);
  const radius = px(4);
  const padding = px(2.5);
  const occupied = markers.map(({ x, y }) => ({
    x: x - radius - padding,
    y: y - radius - padding,
    width: 2 * (radius + padding),
    height: 2 * (radius + padding),
  }));
  const missing = [];

  // Сначала размещаем северные подписи: у верхнего края меньше свободного места.
  const placementOrder = [...markers].sort((a, b) => a.y - b.y);
  for (const { name, x, y, dot, label, leader, hit } of placementOrder) {
    setAttributes(dot, { r: radius, "stroke-width": px(1.15) });
    label.removeAttribute("visibility");
    setAttributes(label, { x: 0, y: 0, "font-size": px(fontSize), "stroke-width": px(2.5) });
    const text = label.getBBox();
    const gap = px(13);
    const offsets = [0, -text.height, text.height, -2 * text.height, 2 * text.height,
      -3 * text.height, 3 * text.height];
    const positions = offsets.flatMap((dy) => [1, -1].map((side) => ({
      x: (side === 1 ? x + gap : x - gap - text.width) - padding,
      y: y + dy - text.height / 2 - padding,
      width: text.width + 2 * padding,
      height: text.height + 2 * padding,
      side,
    })));
    const position = positions.find((box) => box.x >= left + padding && box.y >= top + padding
      && box.x + box.width <= left + width - padding && box.y + box.height <= top + height - padding
      && !occupied.some((other) => overlaps(box, other)));

    if (!position) {
      label.setAttribute("visibility", "hidden");
      leader.setAttribute("visibility", "hidden");
      hit?.setAttribute("visibility", "hidden");
      missing.push(name);
      continue;
    }

    occupied.push(position);
    if (hit) {
      const { x, y, width, height } = position;
      setAttributes(hit, { x, y, width, height, visibility: "visible" });
    }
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

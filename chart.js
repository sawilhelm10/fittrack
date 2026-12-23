// A small line chart drawn as SVG, so there's no chart library to load.
// points: [{ date: "YYYY-MM-DD", <key>: number }], oldest first, at least two.
// series: [{ key, label, color, decimals }]. They share one axis, so they must be in the same unit.
// decimals is how precisely to show the selected value; whole numbers if left out.
// A series can also have describe, a function that turns a value into a word to show after it.
// circle: true on a series circles its highest point in red, the first time it was reached.
// bands: optional [{ name, from, to, color }], shaded behind the lines to show what a value means.
// target: optional { name, value }, a dashed line across the chart. The axis stretches to include it.
const SVG = "http://www.w3.org/2000/svg";

function node(tag, attrs, text) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text !== undefined) el.textContent = text;
  return el;
}

const shortDate = (date) =>
  new Date(`${date}T00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "2-digit" });

// Round gridline values (steps of 1, 2 or 5 times a power of ten) covering the data.
function ticksFor(min, max) {
  const rough = (max - min || max || 1) / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].find((m) => m * power >= rough) * power);
  const ticks = [];
  for (let t = Math.floor(min / step) * step; t < max + step; t += step) ticks.push(t);
  return ticks;
}

export function drawChart(box, points, series, unit, { bands = [], target } = {}) {
  const width = box.clientWidth, height = 200;
  const left = 38, right = width - 10, top = 14, bottom = height - 24;
  const values = points.flatMap((p) => series.map((s) => p[s.key]));
  if (target) values.push(target.value);
  const ticks = ticksFor(Math.min(...values), Math.max(...values));
  const times = points.map((p) => Date.parse(p.date));
  const x = (i) => left + 6 + (times[i] - times[0]) / (times.at(-1) - times[0]) * (right - left - 12);
  const y = (v) => bottom - (v - ticks[0]) / (ticks.at(-1) - ticks[0]) * (bottom - top);

  // The legend doubles as the readout for whichever point is selected.
  const readout = document.createElement("div");
  readout.className = "readout";
  const svg = node("svg", { width, height, role: "img", "aria-label": `${series.map((s) => s.label).join(" and ")} over time` });

  for (const band of bands) {
    // Only the part of the band that's within the axis.
    const low = Math.max(band.from, ticks[0]), high = Math.min(band.to, ticks.at(-1));
    if (low >= high) continue;
    const size = y(low) - y(high);
    svg.append(node("rect", { x: left, y: y(high), width: right - left, height: size, fill: band.color, class: "band" }));
    if (size >= 16) svg.append(node("text", { x: left + 6, y: y(low) - 5, class: "band-name" }, band.name));
  }
  for (const t of ticks) {
    svg.append(node("line", { x1: left, x2: right, y1: y(t), y2: y(t), class: "grid" }));
    svg.append(node("text", { x: left - 6, y: y(t) + 4, "text-anchor": "end" }, t));
  }
  svg.append(node("text", { x: left, y: height - 6 }, shortDate(points[0].date)));
  svg.append(node("text", { x: right, y: height - 6, "text-anchor": "end" }, shortDate(points.at(-1).date)));
  if (target) {
    const at = y(target.value);
    svg.append(node("line", { x1: left, x2: right, y1: at, y2: at, class: "target" }));
    // The name sits above the line, or below it at the very top of the chart.
    svg.append(node("text", { x: left + 6, y: at < top + 16 ? at + 14 : at - 5 }, `${target.name} ${target.value}${unit}`));
  }
  const cursor = node("line", { y1: top, y2: bottom, class: "cursor" });
  svg.append(cursor);
  for (const s of series) {
    svg.append(node("polyline", {
      points: points.map((p, i) => `${x(i)},${y(p[s.key])}`).join(" "),
      fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round"
    }));
    if (s.circle) {
      const all = points.map((p) => p[s.key]), best = all.indexOf(Math.max(...all));
      svg.append(node("ellipse", { cx: x(best), cy: y(all[best]), rx: 11, ry: 9, class: "circle" }));
    }
  }
  const dots = series.map((s) => node("circle", { r: 5, fill: s.color, stroke: "#fbf8ee", "stroke-width": 2 }));
  svg.append(...dots);

  function select(i) {
    cursor.setAttribute("x1", x(i));
    cursor.setAttribute("x2", x(i));
    dots.forEach((dot, k) => { dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(points[i][series[k].key])); });
    readout.replaceChildren(shortDate(points[i].date), ...series.map((s) => {
      const item = document.createElement("span");
      const swatch = document.createElement("i");
      swatch.style.background = s.color;
      const value = document.createElement("strong");
      value.textContent = `${points[i][s.key].toFixed(s.decimals ?? 0)}${unit}`;
      item.append(swatch, `${s.label} `, value);
      if (s.describe) item.append(` ${s.describe(points[i][s.key])}`);
      return item;
    }));
  }
  // Tapping or dragging anywhere picks the nearest point.
  const pick = (e) => {
    const px = e.clientX - svg.getBoundingClientRect().left;
    let best = 0;
    points.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; });
    select(best);
  };
  svg.addEventListener("pointerdown", pick);
  svg.addEventListener("pointermove", pick);
  box.replaceChildren(readout, svg);
  select(points.length - 1);
}

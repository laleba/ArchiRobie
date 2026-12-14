export const layouts = {
  inner: {
    title: "Frame with interior columns",
    detail: "Proposes a central row of supports. Divides the shorter direction into two spans.",
    check: "Review interior columns alongside circulation and layout.",
  },
  edge: {
    title: "Perimeter-column frame",
    detail: "Places columns around the perimeter. Transverse beams cross the shorter direction in a single span.",
    check: "Check clear story height when evaluating member depth and potential deflection.",
  },
};

export function rectangularEnvelope(points) {
  const low = [Infinity, Infinity, Infinity];
  const high = [-Infinity, -Infinity, -Infinity];
  for (const point of points) {
    for (let i = 0; i < 3; i++) {
      if (!Number.isFinite(point[i])) throw new Error("Massing coordinates could not be read.");
      low[i] = Math.min(low[i], point[i]);
      high[i] = Math.max(high[i], point[i]);
    }
  }
  const size = high.map((at, i) => at - low[i]);
  if (size.some(at => !Number.isFinite(at) || at < 0.1)) {
    throw new Error("Choose a three-dimensional mass.");
  }
  const faces = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < points.length; i += 3) {
    const tri = points.slice(i, i + 3);
    const first = tri[0];
    const axis = first.findIndex((at, dim) => {
      const tolerance = Math.max(0.001, size[dim] * 0.0001);
      return (Math.abs(at - low[dim]) <= tolerance || Math.abs(at - high[dim]) <= tolerance) &&
        tri.every(point => Math.abs(point[dim] - at) <= tolerance);
    });
    if (axis < 0) throw new Error("This pilot reads a single axis-aligned rectangular prism.");
    const a = (axis + 1) % 3, b = (axis + 2) % 3;
    const [p, q, r] = tri;
    const area = Math.abs((q[a] - p[a]) * (r[b] - p[b]) - (r[a] - p[a]) * (q[b] - p[b])) / 2;
    const side = Math.abs(first[axis] - low[axis]) < Math.abs(first[axis] - high[axis]) ? 0 : 1;
    faces[axis * 2 + side] += area;
  }
  if (faces.some((area, face) => {
    const axis = Math.floor(face / 2);
    const target = size[(axis + 1) % 3] * size[(axis + 2) % 3];
    return Math.abs(area - target) > target * 0.01;
  })) throw new Error("The mass must be a single closed rectangular prism.");
  return { width: size[0], depth: size[1], height: size[2] };
}

export function readObjMassing(text) {
  const vertices = [];
  const triangles = [];
  for (const line of text.split(/\r?\n/)) {
    const [tag, ...attributes] = line.split("#", 1)[0].trim().split(/\s+/);
    if (tag === "v") vertices.push(attributes.slice(0, 3).map(Number));
    if (tag !== "f") continue;
    const points = attributes.map(attribute => {
      const index = Number(attribute.split("/")[0]);
      return vertices[index < 0 ? vertices.length + index : index - 1];
    });
    if (points.length < 3 || points.some(point => !point || point.length !== 3)) {
      throw new Error("OBJ faces could not be read.");
    }
    for (let i = 1; i + 1 < points.length; i++) triangles.push(points[0], points[i], points[i + 1]);
  }
  return rectangularEnvelope(triangles);
}

export function planContour({ width, depth, arcRise = 0 }) {
  const alongX = width >= depth;
  const long = Math.max(width, depth);
  const short = Math.min(width, depth);
  const rise = Math.min(Math.max(0, arcRise), long / 4);
  const toPlan = (u, v) => alongX ? [u, v] : [v, u];
  const radius = rise ? long ** 2 / (8 * rise) + rise / 2 : Infinity;
  const frontAt = u => rise ? -u * (long - u) /
    (Math.sqrt(radius ** 2 - (u - long / 2) ** 2) + radius - rise) : 0;
  const edge = (from, to, intervals) => Array.from({ length: intervals + 1 }, (_, i) => {
    const u = from + (to - from) * i / intervals;
    return toPlan(u, frontAt(u));
  });
  // The spacing is a geometric assumption for the comparison.
  const bays = Math.max(2, Math.ceil(long / 6));
  const front = edge(0, long, rise ? 12 * bays : 1);
  const footprint = [...front, toPlan(long, short), toPlan(0, short)];
  return {
    alongX, long, short, rise, bays, frontAt, toPlan, edge, front, footprint,
    handle: toPlan(long / 2, -rise),
    bounds: [alongX ? 0 : -rise, alongX ? -rise : 0, width, depth],
  };
}

function beamFootprint(a, b, span) {
  const half = .10;
  const dx = -(b[1] - a[1]) * half / span;
  const dy = (b[0] - a[0]) * half / span;
  return [[a[0] + dx, a[1] + dy], [a[0] - dx, a[1] - dy],
    [b[0] - dx, b[1] - dy], [b[0] + dx, b[1] + dy]];
}

export function massingLayout(mass, id) {
  const { width, depth, stories, height } = mass;
  const contour = planContour(mass);
  const { alongX, long, short, rise, bays, toPlan, frontAt, edge, footprint, bounds } = contour;
  const heightPerStory = height / stories;
  const rows = id === "inner" ? 2 : 1;
  const longMarks = Array.from({ length: bays + 1 }, (_, i) => (long / bays) * i);
  const shortMarks = Array.from({ length: rows + 1 }, (_, i) => (short / rows) * i);
  const marksX = alongX ? longMarks : shortMarks;
  const marksY = alongX ? shortMarks : longMarks;
  const grid = longMarks.map(u => {
    const front = frontAt(u);
    return shortMarks.map(v => toPlan(u, front + (short - front) * v / short));
  });

  const typical = [];
  const transverseSpans = [];
  const beamSpans = [];
  let edgeGap = 0;
  function addBeam(key, start, end, transverse) {
    const span = Math.hypot(end[0] - start[0], end[1] - start[1]);
    beamSpans.push(span);
    if (transverse) transverseSpans.push(span);
    typical.push({ type: "beam", key, span, geometry: { polygon: beamFootprint(start, end, span), z: -.42, height: .29 } });
  }

  for (const [i, station] of grid.entries()) {
    for (const [j, center] of station.entries()) {
      const key = (i + 1) + "." + (j + 1);
      const [x, y] = center;
      typical.push({ type: "column", key: "K" + key, center,
        geometry: { x: x - .14, y: y - .14, z: -heightPerStory, width: .28, length: .28, height: heightPerStory - .13 } });
      if (j < rows) addBeam("BE" + key, center, station[j + 1], true);
      if (i >= bays) continue;
      const next = grid[i + 1];
      addBeam("BB" + key, center, next[j], false);
      if (j >= rows) continue;

      const panelEdge = j === 0 && rise ? edge(longMarks[i], longMarks[i + 1], 12) : [center, next[j]];
      const polygon = [...panelEdge, next[j + 1], station[j + 1]];
      typical.push({ type: "slab", key: "D" + key, geometry: { polygon, z: -.13, height: .13 } });
      if (j === 0 && rise) {
        const dx = next[0][0] - x, dy = next[0][1] - y;
        const chord = Math.hypot(dx, dy);
        for (const [px, py] of panelEdge) {
          edgeGap = Math.max(edgeGap, Math.abs(dx * (py - y) - dy * (px - x)) / chord);
        }
      }
    }
  }

  const levels = Array.from({ length: stories }, (_, id) => ({ id, elevation: id * heightPerStory }));
  const elements = levels.flatMap(({ id: level, elevation }) => typical.map(({ key, geometry, ...item }) => ({
    ...item, id: key + " / " + (level + 1), level,
    geometry: { ...geometry, z: elevation + heightPerStory + geometry.z },
  })));
  return {
    massing: true, width, length: depth, totalHeight: height, heightPerStory, levels, elements, marksX, marksY,
    spanX: marksX[1] - marksX[0], spanY: marksY[1] - marksY[0], footprint, planBounds: bounds, arcRise: rise,
    frameLines: grid.map(station => [station[0], station.at(-1)]),
    minTransverse: Math.min(...transverseSpans), maxTransverse: Math.max(...transverseSpans),
    maxBeam: Math.max(...beamSpans), edgeGap,
    interior: (bays - 1) * (rows - 1), columnsPerStory: grid.length * grid[0].length,
  };
}

const floorTolerance = 0.18;
const clearance = 0.20;
const snapDistance = 0.38;
const point = (x, z) => [x, z];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const subtract = (a, b) => [a[0] - b[0], a[1] - b[1]];
const scale = (a, factor) => [a[0] * factor, a[1] * factor];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const length = a => Math.hypot(...a);
const distance = (a, b) => length(subtract(a, b));
const mix = (a, b, fraction) => add(a, scale(subtract(b, a), fraction));

export const isWall = type => type === "IFCWALL" || type === "IFCWALLSTANDARDCASE";
export const isExisting = type => type === "IFCCOLUMN" || type === "IFCBEAM" || type === "IFCFOOTING";
const isOpening = type => type === "IFCDOOR" || type === "IFCWINDOW" || type === "IFCOPENINGELEMENT";

function nearHeight(bounds, height, tolerance = 0) {
  return bounds[1] - tolerance <= height && bounds[4] + tolerance >= height;
}

export function sliceTriangles(element, height) {
  if (!nearHeight(element.bounds, height)) return [];
  const segments = [];
  const values = element.points;
  for (let i = 0; i < values.length; i += 9) {
    const sides = [];
    for (let j = 0; j < 3; j++) {
      const a = i + j * 3, b = i + (j + 1) % 3 * 3;
      const from = values[a + 1], to = values[b + 1];
      if ((from < height) === (to < height)) continue;
      const t = (height - from) / (to - from);
      sides.push(point(values[a] + (values[b] - values[a]) * t, values[a + 2] + (values[b + 2] - values[a + 2]) * t));
    }
    if (sides.length === 2 && distance(...sides) > 0.0001) segments.push(sides);
  }
  return segments;
}

function horizontalFaces(element, elevation) {
  const result = [];
  const v = element.points;
  for (let i = 0; i < v.length; i += 9) {
    if ([v[i + 1], v[i + 4], v[i + 7]].some(y => Math.abs(y - elevation) > floorTolerance)) continue;
    if (Math.max(v[i+1],v[i+4],v[i+7]) - Math.min(v[i+1],v[i+4],v[i+7]) > 0.035) continue;
    const a = point(v[i], v[i + 2]), b = point(v[i + 3], v[i + 5]), c = point(v[i + 6], v[i + 8]);
    const signed = cross(subtract(b, a), subtract(c, a));
    if (Math.abs(signed) < 0.00001) continue;
    result.push({ a, b: signed > 0 ? b : c, c: signed > 0 ? c : b, area: Math.abs(signed) / 2 });
  }
  return result;
}

function spanFromWall(element, segments) {
  let best;
  let bestLength = 0;
  for (const [start, end] of segments) {
    const span = distance(start, end);
    if (span > bestLength) {
      bestLength = span;
      best = subtract(end, start);
    }
  }
  if (bestLength < 0.8) return null;
  const axis = scale(best, 1 / bestLength);
  const perpendicular = [-axis[1], axis[0]];
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (const segment of segments) {
    for (const end of segment) {
      const along = dot(end, axis), across = dot(end, perpendicular);
      left = Math.min(left, along);
      right = Math.max(right, along);
      bottom = Math.min(bottom, across);
      top = Math.max(top, across);
    }
  }
  const width = top - bottom;
  if (width > 1.10 || right - left < 1.7 || (right - left) / Math.max(width, 0.05) < 3) return null;
  const shift = scale(perpendicular, (top + bottom) / 2);
  return { key: element.key, a: add(scale(axis, left), shift), b: add(scale(axis, right), shift), axis, span: right - left, width };
}

function floorFootprints(model, level) {
  return model.elements.filter(element => element.type === "IFCSLAB" && nearHeight(element.bounds, level.elevation, floorTolerance))
    .flatMap(element => horizontalFaces(element, level.elevation));
}

export function describeLevels(model) {
  return model.levels.map(level => {
    const faces = floorFootprints(model, level);
    const area = faces.reduce((sum, shape) => sum + shape.area, 0);
    return { ...level, area, count: faces.length };
  });
}

export function buildPlan(model, level) {
  const height = level.elevation + 1.1;
  const walls = [];
  const outlines = [];
  const openings = [];
  const existing = [];
  const occupiedColumns = [];
  for (const element of model.elements) {
    const { type, bounds } = element;
    if (isOpening(type) && bounds[1] < level.elevation + 2.1 && bounds[4] > level.elevation + 0.05) {
      openings.push(bounds);
    }
    if (isExisting(type)) {
      if (type === "IFCCOLUMN" && bounds[1] < level.elevation + 2.1 && bounds[4] > level.elevation + 0.05) occupiedColumns.push(bounds);
      if (nearHeight(bounds, height)) existing.push(...sliceTriangles(element, height));
      continue;
    }
    if (!isWall(type) && !["IFCPLATE", "IFCMEMBER", "IFCDOOR", "IFCWINDOW", "IFCCURTAINWALL", "IFCSTAIR", "IFCSTAIRFLIGHT"].includes(type)) continue;
    const segments = sliceTriangles(element, height);
    if (!segments.length) continue;
    outlines.push(...segments);
    if (isWall(type)) {
      const wall = spanFromWall(element, segments);
      if (wall) walls.push(wall);
    }
  }
  const slabs = floorFootprints(model, level);
  return { level, height, walls, outlines, openings, existing, occupiedColumns, slabs };
}

function pointInFace(p, face) {
  const { a, b, c } = face;
  return cross(subtract(b, a), subtract(p, a)) >= -0.0001 &&
    cross(subtract(c, b), subtract(p, b)) >= -0.0001 &&
    cross(subtract(a, c), subtract(p, c)) >= -0.0001;
}

function containsFloor(plan, p) {
  return plan.slabs.some(face => pointInFace(p, face));
}

function obstructed(bounds, [x, z]) {
  return bounds.some(b => b[0] - clearance <= x && x <= b[3] + clearance &&
    b[2] - clearance <= z && z <= b[5] + clearance);
}

function lineDistance(p, line) {
  const run = dot(subtract(p, line.a), line.axis);
  return distance(p, add(line.a, scale(line.axis, Math.min(line.span, Math.max(0, run)))));
}

function junction(first, second) {
  const div = cross(first.axis, second.axis);
  if (Math.abs(div) < 0.32) return null;
  const delta = subtract(second.a, first.a);
  const a = cross(delta, second.axis) / div;
  const b = cross(delta, first.axis) / div;
  if (a < -snapDistance || a > first.span + snapDistance || b < -snapDistance || b > second.span + snapDistance) return null;
  return add(first.a, scale(first.axis, a));
}

function parallelOverlap(first, second) {
  if (Math.abs(cross(first.axis, second.axis)) > 0.07) return null;
  const projections = [second.a, second.b].map(end => dot(subtract(end, first.a), first.axis));
  const begin = Math.max(0, Math.min(...projections));
  const finish = Math.min(first.span, Math.max(...projections));
  if (finish - begin < 1.75) return null;
  const ends = [begin, finish].map(run => add(first.a, scale(first.axis, run)));
  if (ends.some(end => lineDistance(end, second) > snapDistance)) return null;
  return ends;
}

function clearRuns(ends, predicate) {
  const [a, b] = ends;
  const steps = Math.ceil(distance(a, b) / 0.25);
  let start = null;
  const runs = [];
  for (let s = 0; s <= steps + 1; s++) {
    const p = s <= steps ? mix(a, b, s / steps) : null;
    if (p && predicate(p)) {
      if (start === null) start = s;
    } else if (start !== null) {
      const from = mix(a, b, start / steps), to = mix(a, b, (s - 1) / steps);
      if (distance(from, to) >= 1.50) runs.push([from, to]);
      start = null;
    }
  }
  return runs;
}

export function suggest(lower, upper) {
  const blocked = [...lower.openings, ...upper.openings, ...lower.occupiedColumns, ...upper.occupiedColumns];
  const valid = p => containsFloor(lower, p) && containsFloor(upper, p) && !obstructed(blocked, p);
  const walls = [];
  for (const first of lower.walls) {
    for (const second of upper.walls) {
      const span = parallelOverlap(first, second);
      if (!span) continue;
      for (const [a, b] of clearRuns(span, valid)) {
        if (walls.some(item => distance(mix(item.a, item.b, 0.5), mix(a, b, 0.5)) < 0.75)) continue;
        walls.push({ a, b, matched: [first.key, second.key], kind: "wall", length: distance(a, b) });
      }
    }
  }

  const nearWallCandidate = p => walls.some(wall =>
    lineDistance(p, { ...wall, axis: scale(subtract(wall.b, wall.a), 1 / wall.length), span: wall.length }) < 0.70);
  const found = [];
  for (const [base, comparison] of [[lower, upper], [upper, lower]]) {
    base.walls.forEach((first, i) => {
      for (const second of base.walls.slice(i + 1)) {
        const p = junction(first, second);
        if (!p || !valid(p) || nearWallCandidate(p)) continue;
        const match = comparison.walls.find(line => lineDistance(p, line) <= snapDistance);
        found.push({ a: p, matched: match ? [first.key, second.key, match.key] : [first.key, second.key], aligned: !!match, kind: "column", baseName: base.level.name });
      }
    });
  }
  if (!found.length) {
    for (const base of [upper, lower]) {
      for (const line of base.walls) {
        const p = mix(line.a, line.b, 0.5);
        if (line.span < 3 || !valid(p) || nearWallCandidate(p)) continue;
        found.push({ a: p, matched: [line.key], aligned: false, kind: "column", baseName: base.level.name });
      }
    }
  }
  found.sort((a, b) => Number(b.aligned) - Number(a.aligned) || b.matched.length - a.matched.length);
  const columns = [];
  for (const option of found) {
    if (!columns.some(item => distance(option.a, item.a) < 1.75)) columns.push(option);
    if (columns.length === 16) break;
  }
  return [
    ...columns.map((candidate, i) => ({ ...candidate, id: "K-" + (i+1) })),
    ...walls.map((candidate, i) => ({ ...candidate, id: "P-" + (i+1) })),
  ];
}

function lineInSlab([a, b], slabFaces) {
  const direction = subtract(b, a);
  const ranges = [];
  for (const { a: p, b: q, c: r } of slabFaces) {
    let lo = 0, hi = 1;
    for (const [from, to] of [[p,q],[q,r],[r,p]]) {
      const side = subtract(to, from);
      const start = cross(side, subtract(a, from)) + 0.00002;
      const change = cross(side, direction);
      if (Math.abs(change) < 0.00000001) {
        if (start < 0) hi = -1;
      } else if (change > 0) {
        lo = Math.max(lo,-start/change);
      } else {
        hi = Math.min(hi,-start/change);
      }
    }
    if (lo <= hi) ranges.push([lo,hi]);
  }
  ranges.sort((a,b) => a[0]-b[0]);
  let reach = 0;
  for (const [lo,hi] of ranges) {
    if (lo > reach + 0.0001) return false;
    reach = Math.max(reach,hi);
    if (reach >= 0.9999) return true;
  }
  return false;
}

function incompatibleLinks(a,b,c,d) {
  const side = (p,q,r) => cross(subtract(q,p),subtract(r,p));
  const eps = 0.0001;
  const between = (p,q,r) => Math.abs(side(p,q,r)) < eps &&
    dot(subtract(r,p),subtract(r,q)) < -eps;
  return (side(a,b,c) * side(a,b,d) < -eps && side(c,d,a) * side(c,d,b) < -eps) ||
    between(a,b,c) || between(a,b,d) || between(c,d,a) || between(c,d,b);
}

function panelFits(plan, [a,b,c]) {
  const n = Math.ceil(Math.max(distance(a,b),distance(b,c),distance(c,a))/0.45);
  for (let i=1;i<n;i++) {
    for (let j=1;j<n-i;j++) {
      const point=add(a,add(scale(subtract(b,a),i/n),scale(subtract(c,a),j/n)));
      if (!containsFloor(plan,point)) return false;
    }
  }
  return containsFloor(plan,scale(add(add(a,b),c),1/3));
}

export function buildSystem(lower, upper) {
  const vertical = suggest(lower,upper);
  const nodes = [];
  const edges = [];
  for (const support of vertical) {
    if (support.kind === "column") {
      nodes.push({ at:support.a, support:support.id });
      continue;
    }
    const first = nodes.length;
    nodes.push(
      { at:support.a, support:support.id },
      { at:support.b, support:support.id },
    );
    if (lineInSlab([support.a,support.b],upper.slabs)) edges.push({ i:first,j:first+1,id:support.id });
  }
  const possibilities = [];
  for (const [i,node] of nodes.entries()) {
    for (let j=i+1;j<nodes.length;j++) {
      const partner=nodes[j];
      if (node.support===partner.support) continue;
      const length=distance(node.at,partner.at);
      if (length>=1.25) possibilities.push({ i,j,length });
    }
  }
  possibilities.sort((a,b)=>a.length-b.length);
  const beams = [];
  for (const candidate of possibilities) {
    const {i,j,length}=candidate;
    const [a,b]=[nodes[i].at,nodes[j].at];
    if (edges.some(edge=>incompatibleLinks(a,b,nodes[edge.i].at,nodes[edge.j].at))) continue;
    if (!lineInSlab([a,b],upper.slabs)) continue;
    const id="B-"+(beams.length+1);
    edges.push({ i,j,id });
    beams.push({ kind:"beam",id,a,b,length, supports:[nodes[i].support,nodes[j].support] });
  }

  const edgeMap=new Map(edges.map(edge=>[edge.i+":"+edge.j,edge.id]));
  const panels=[];
  for (const { i,j } of edges) {
    for (let k=j+1;k<nodes.length;k++) {
      const other=edgeMap.get(i+":"+k), third=edgeMap.get(j+":"+k);
      if (!other || !third) continue;
      const boundary=[edgeMap.get(i+":"+j),other,third];
      if (!boundary.some(id=>id.startsWith("B-"))) continue;
      const a=nodes[i].at, b=nodes[j].at, c=nodes[k].at;
      const signed=cross(subtract(b,a),subtract(c,a));
      const area=Math.abs(signed)/2;
      if (area<1.25) continue;
      const points=signed>0?[a,b,c]:[a,c,b];
      const face={ a:points[0],b:points[1],c:points[2] };
      if (nodes.some((node,index)=>index!==i&&index!==j&&index!==k&&pointInFace(node.at,face))) continue;
      if (!panelFits(upper,points)) continue;
      panels.push({ kind:"slab",id:"D-"+(panels.length+1),a:points[0],b:points[1],c:points[2],area,supports:[...new Set(boundary)] });
    }
  }
  return [...vertical,...beams,...panels];
}

export function systemBounds(items,elevations) {
  if (!items.length || !elevations) return null;
  const local = items.filter(item=>item.kind==="beam" || item.kind==="slab");
  const points = (local.length ? local : items).flatMap(({a,b,c})=>[a,b,c].filter(Boolean));
  const pad = 2;
  return [
    Math.min(...points.map(p=>p[0]))-pad,elevations[0]-0.6,Math.min(...points.map(p=>p[1]))-pad,
    Math.max(...points.map(p=>p[0]))+pad,elevations[1]+0.6,Math.max(...points.map(p=>p[1]))+pad,
  ];
}

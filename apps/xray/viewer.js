import { fmt, layerDefs, levels, storyHeight } from "./model.js?v=11";

const defaultCamera = { azimuth: -0.55, elevation: 0.47, zoom: 1, panX: 0, panY: 0 };
const axisLetter = index => String.fromCharCode(65 + index);
const mono = '"Cascadia Mono", Consolas, "Liberation Mono", monospace';
const clamp = (number, min, max) => Math.max(min, Math.min(max, number));

function fillColor(hex, alpha) {
  return hex + Math.round(clamp(alpha, 0, 1) * 255).toString(16).padStart(2, "0");
}

function scaledColor(hex, intensity) {
  const rgb = hex.slice(1).match(/../g).map(value => Math.round(parseInt(value, 16) * intensity));
  return "#" + rgb.map(value => clamp(value, 0, 255).toString(16).padStart(2, "0")).join("");
}

function faceList(box) {
  const { x, y, z, width, length, height } = box;
  const x1 = x + width, y1 = y + length, z1 = z + height;
  const a = [x, y, z], b = [x1, y, z], c = [x1, y1, z], d = [x, y1, z];
  const e = [x, y, z1], f = [x1, y, z1], g = [x1, y1, z1], h = [x, y1, z1];
  return [
    { points: [a, d, h, e], axis: 0, side: -1, light: 0.79 },
    { points: [b, c, g, f], axis: 0, side: 1, light: 0.78 },
    { points: [a, b, f, e], axis: 1, side: -1, light: 0.93 },
    { points: [d, c, g, h], axis: 1, side: 1, light: 0.96 },
    { points: [e, f, g, h], axis: 2, side: 1, light: 1.13 },
  ];
}

function prismFaces({ polygon, z, height }) {
  const top = polygon.map(([x, y]) => [x, y, z + height]);
  const bottom = polygon.map(([x, y]) => [x, y, z]);
  const nextIndex = i => (i + 1) % polygon.length;
  const orientation = Math.sign(polygon.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = polygon[nextIndex(i)];
    return sum + x * nextY - y * nextX;
  }, 0));
  const sides = polygon.map(([x, y], i) => {
    const j = nextIndex(i);
    const [nextX, nextY] = polygon[j];
    return { points: [bottom[i], bottom[j], top[j], top[i]],
      normal: [orientation * (nextY - y), orientation * (x - nextX)], light: .86 };
  });
  return [...sides, { points: top, axis: 2, side: 1, light: 1.13 }];
}

function centerOfPolygon(points) {
  return points.reduce(([x, y], [px, py]) => [x + px / points.length, y + py / points.length], [0, 0]);
}

function pointsAround(x, y, size) {
  return [[x - size, y - size], [x + size, y - size], [x + size, y + size], [x - size, y + size]];
}

function contains(points, x, y) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const { x: a, y: b } = points[i], { x: c, y: d } = points[j];
    if ((b > y) !== (d > y) && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside;
  }
  return inside;
}

function screenStrip(from, to, halfWidth) {
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const wx = (to.y - from.y) * halfWidth / len, wy = (from.x - to.x) * halfWidth / len;
  return [
    { x: from.x + wx, y: from.y + wy }, { x: to.x + wx, y: to.y + wy },
    { x: to.x - wx, y: to.y - wy }, { x: from.x - wx, y: from.y - wy },
  ];
}

export function createViewer(canvas, axes) {
  const ctx = canvas.getContext("2d");
  let camera = { ...defaultCamera };
  let current;
  let hitZones = [];
  let frame;
  let axesKey;

  function resize() {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const physicalWidth = Math.round(width * ratio), physicalHeight = Math.round(height * ratio);
    if (canvas.width !== physicalWidth || canvas.height !== physicalHeight) {
      canvas.width = physicalWidth;
      canvas.height = physicalHeight;
    }
    ctx.setTransform(physicalWidth / width, 0, 0, physicalHeight / height, 0, 0);
    return { width, height };
  }

  function polygon(points, fill, stroke, lineWidth = 1) {
    ctx.beginPath();
    points.forEach(({ x, y }, i) => i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.lineWidth = lineWidth; ctx.strokeStyle = stroke; ctx.stroke(); }
  }

  function line(a, b, color, width = 1, dash = []) {
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function label(value, at, color = "#9eafb8", align = "center", fontSize = 10) {
    ctx.font = fontSize + "px " + mono;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(value, at.x, at.y);
  }

  function axisBubble(value, at) {
    ctx.beginPath();
    ctx.arc(at.x, at.y, 8, 0, 2 * Math.PI);
    ctx.fillStyle = "#171f24";
    ctx.fill();
    ctx.strokeStyle = "#54636b";
    ctx.lineWidth = 1;
    ctx.stroke();
    label(value, at, "#c0cdd3", "center", 9);
  }

  function drawAxes(isPlan) {
    const key = isPlan ? "plan" : camera.azimuth.toFixed(2) + ":" + camera.elevation.toFixed(2);
    if (axesKey === key) return;
    axesKey = key;
    const origin = {x: 31, y: 30};
    const a = camera.azimuth, e = camera.elevation;
    const directions = isPlan
      ? [["X", 20, 0, "#f3a677"], ["Y", 0, 16, "#77c8bd"]]
      : [["X", Math.cos(a) * 20, Math.sin(e) * Math.sin(a) * 20, "#f3a677"],
         ["Y", -Math.sin(a) * 20, Math.sin(e) * Math.cos(a) * 20, "#77c8bd"],
         ["Z", 0, -Math.cos(e) * 21, "#9daecc"]];
    axes.innerHTML = '<svg viewBox="0 0 62 53" xmlns="http://www.w3.org/2000/svg">' + directions.map(([letter, x, y, color]) => {
      const textX = origin.x + x * 1.15 + Math.sign(x) * 1.5;
      const textY = origin.y + y * 1.16 + Math.sign(y);
      return '<path d="M'+origin.x+' '+origin.y+'L'+(origin.x+x)+' '+(origin.y+y)+'" stroke="'+color+'" stroke-width="1.2"/><text x="'+textX+'" y="'+textY+'" dominant-baseline="central" text-anchor="middle" fill="'+color+'" font-family="monospace" font-size="9">'+letter+'</text>';
    }).join("") + '<circle cx="31" cy="30" r="2" fill="#b9c7cc"/></svg>';
  }

  function drawGround(project, model, bottom) {
    const { width, length, marksX, marksY } = model;
    const z = bottom - 0.10;
    const pad = 1.25;
    const q = (x, y) => project([x, y, z]);
    const [minX, minY, maxX, maxY] = model.planBounds ?? [0, 0, width, length];
    polygon([q(minX-pad,minY-pad),q(maxX+pad,minY-pad),q(maxX+pad,maxY+pad),q(minX-pad,maxY+pad)], "#131a1ecf", "#4a5961");
    if (model.arcRise) {
      for (const [from, to] of model.frameLines) line(q(...from), q(...to), "#65787e77", 1, [4, 4]);
      return;
    }
    for (const x of marksX) {
      line(q(x, -pad), q(x, length + 1.45), "#5c6b728c", 1);
      axisBubble(axisLetter(marksX.indexOf(x)), q(x, length + 1.7));
    }
    for (const y of marksY) {
      line(q(-1.48, y), q(width + pad, y), "#5c6b728c", 1);
      axisBubble(String(marksY.indexOf(y) + 1), q(-1.78, y));
    }
    for (let i = 0; i < marksX.length - 1; i++) {
      line(q(marksX[i] + model.spanX / 2, -pad), q(marksX[i] + model.spanX / 2, length + pad), "#38474f69", 1, [3, 4]);
    }
    for (let j = 0; j < marksY.length - 1; j++) {
      line(q(-pad, marksY[j] + model.spanY / 2), q(width + pad, marksY[j] + model.spanY / 2), "#38474f69", 1, [3, 4]);
    }
  }

  function drawArchitecture(faces, project, model, activeLevel, opacity) {
    const { width, length, marksX, marksY } = model;
    const alpha = opacity / 100;
    if (model.massing) {
      const shell = { polygon: model.footprint, z: 0, height: model.totalHeight };
      for (const face of prismFaces(shell)) {
        const points = face.points.map(project);
        faces.push({
          points, depth: points.reduce((sum, item) => sum + item.depth, 0) / 4,
          fill: fillColor("#526874", alpha * .65), stroke: face.normal ? null : "#a1b6c17e",
        });
      }
      return;
    }
    const floorLevels = activeLevel === "all" ? levels : [levels[activeLevel]];
    function facade(p, q, z0, z1) {
      const makePoint = ([x, y], z) => project([x, y, z]);
      const points = [makePoint(p,z0),makePoint(q,z0),makePoint(q,z1),makePoint(p,z1)];
      const zMid = z0 + (z1 - z0) * 0.62;
      const glass = [makePoint(p,zMid),makePoint(q,zMid)];
      const center = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      faces.push({
        points, depth: points.reduce((sum, item) => sum + item.depth, 0) / 4,
        fill: fillColor("#3c4f59", alpha * 0.99), stroke: fillColor("#a1b6c1", 0.23 + alpha * 0.55),
        trim: [glass, [makePoint(center,z0),makePoint(center,z1)]], trimColor: fillColor("#8ba0ac", 0.19 + alpha * 0.46),
      });
    }
    floorLevels.forEach(({ elevation }) => {
      const low = elevation + 0.12, high = elevation + storyHeight - 0.10;
      for (let i = 0; i < marksX.length - 1; i++) {
        facade([marksX[i], -0.18], [marksX[i+1], -0.18], low, high);
        facade([marksX[i], length + 0.18], [marksX[i+1], length + 0.18], low, high);
      }
      for (let j = 0; j < marksY.length - 1; j++) {
        facade([-0.18, marksY[j]], [-0.18, marksY[j+1]], low, high);
        facade([width + 0.18, marksY[j]], [width + 0.18, marksY[j+1]], low, high);
      }
    });
  }

  function pick(x, y) {
    for (let i = hitZones.length - 1; i >= 0; i--) {
      const face = hitZones[i];
      if (contains(face.points, x, y)) return face.id;
    }
    return null;
  }

  function annotate(point, text, frameSize) {
    if (!point || point.x < 0 || point.x > frameSize.width || point.y < 0 || point.y > frameSize.height) return;
    ctx.font = "bold 10px " + mono;
    const width = ctx.measureText(text).width + 15;
    const x = clamp(point.x + 14, 7, frameSize.width - width - 7);
    const y = clamp(point.y - 22, 7, frameSize.height - 27);
    line(point, { x, y: y + 14 }, "#ffb588ca");
    ctx.fillStyle = "#30231b";
    ctx.strokeStyle = "#a36e4c";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, width, 19, 4);
    ctx.fill();
    ctx.stroke();
    label(text, { x: x + width / 2, y: y + 10 }, "#ffd0ad", "center", 10);
  }

  function paint3D(view, size) {
    const { model, items, selection, activeLevel, visibility, opacity } = view;
    const base = activeLevel === "all" ? 0 : (model.levels ?? levels)[activeLevel].elevation;
    const top = activeLevel === "all" ? model.totalHeight : base + (model.heightPerStory ?? storyHeight);
    const a = camera.azimuth, e = camera.elevation, cosA = Math.cos(a), sinA = Math.sin(a);
    const sinE = Math.sin(e), cosE = Math.cos(e);
    const [minX, minY, maxX, maxY] = model.planBounds ?? [0, 0, model.width, model.length];
    const center = [(minX + maxX) / 2, (minY + maxY) / 2, (base + top) / 2];
    const direction = [cosE * sinA, cosE * cosA, sinE];
    const unit = ([x, y, z]) => {
      const dx = x - center[0], dy = y - center[1], dz = z - center[2];
      const depth = sinA * dx + cosA * dy;
      return { u: cosA * dx - sinA * dy, v: sinE * depth - cosE * dz, depth: cosE * depth + sinE * dz };
    };
    const corners = [];
    for (const x of [minX - 2, maxX + 1.45]) {
      for (const y of [minY - 1.45, maxY + 1.8]) {
        for (const z of [base - 0.10, top]) corners.push(unit([x, y, z]));
      }
    }
    const extent = key => Math.max(...corners.map(item => item[key])) - Math.min(...corners.map(item => item[key]));
    const margin = size.width < 500 ? 36 : 76;
    const scale = Math.min((size.width - margin) / extent("u"), (size.height - 57) / extent("v")) * camera.zoom;
    const project = position => {
      const { u, v, depth } = unit(position);
      return { x: size.width / 2 + camera.panX + scale * u, y: size.height * 0.49 + camera.panY + scale * v, depth };
    };
    drawGround(project, model, base);

    const faces = [];
    const anchors = {};
    if (visibility.architecture) drawArchitecture(faces, project, model, activeLevel, opacity);
    items.forEach(element => {
      const { id, geometry, type } = element;
      const color = layerDefs[type].color;
      const selected = id === selection;
      if (type === "brace") {
        const [p, q] = [project(geometry.start), project(geometry.end)];
        const edge = screenStrip(p, q, Math.max(1.3, geometry.diameter * scale * 0.5));
        faces.push({ id, points: edge, depth: (p.depth + q.depth) / 2, fill: color, stroke: selected ? "#ffe1bd" : "#385f5e", selected, lineWidth: selected ? 2 : 0.7 });
        anchors[id] = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        return;
      }
      const { x, y, z, width, length, height, polygon: outline } = geometry;
      const center = outline ? centerOfPolygon(outline) : [x + width / 2, y + length / 2];
      anchors[id] = project([...center, z + height * (type === "column" || type === "wall" ? 0.63 : 1)]);
      const geometryFaces = outline ? prismFaces(geometry) : faceList(geometry);
      geometryFaces.filter(face => face.normal ?
        face.normal[0] * direction[0] + face.normal[1] * direction[1] > 0 :
        direction[face.axis] * face.side > 0).forEach(face => {
        const points = face.points.map(project);
        const isSlab = type === "slab";
        const isWall = type === "wall";
        const light = face.light;
        const alpha = selected ? 0.92 : isSlab ? 0.18 : isWall ? 0.78 : 0.96;
        const edge = selected ? "#ffe0b9" : isSlab ? "#91a5b560" : type === "column" ? "#ffd0a0a0" : fillColor(scaledColor(color, 1.18), 0.68);
        const fill = selected ? (isSlab ? "#e6a67454" : fillColor(scaledColor(color, light * 1.23), alpha)) : fillColor(scaledColor(color, light), alpha);
        faces.push({ id, points, depth: points.reduce((sum, pt) => sum + pt.depth, 0) / 4, fill, stroke: edge, lineWidth: selected ? 1.6 : 0.78, selected });
      });
    });
    faces.sort((first, second) => first.depth - second.depth);
    faces.forEach(face => {
      polygon(face.points, face.fill, face.stroke, face.lineWidth);
      if (face.id) hitZones.push(face);
      if (face.trim) face.trim.forEach(segment => line(...segment, face.trimColor, 0.75));
    });
    faces.filter(face => face.selected).forEach(face => polygon(face.points, null, "#ffd5a3bb", 1.15));
    if (selection) annotate(anchors[selection], selection, size);
  }

  function paintPlan(view, size) {
    const { model, items, visibility, opacity, selection } = view;
    const { marksX, marksY, width, length, spanX, spanY } = model;
    const [minX, minY, maxX, maxY] = model.planBounds ?? [0, 0, width, length];
    const scale = Math.min((size.width - 83) / (maxX - minX + 1), (size.height - 139) / (maxY - minY + 1.1)) * camera.zoom;
    const p = (x, y) => ({ x: size.width * 0.51 + camera.panX + (x - (minX + maxX) / 2) * scale,
      y: size.height * 0.51 + camera.panY + (y - (minY + maxY) / 2) * scale });
    function rect(x, y, w, h) {
      return [p(x,y),p(x+w,y),p(x+w,y+h),p(x,y+h)];
    }
    if (model.arcRise) {
      for (const [from, to] of model.frameLines) line(p(...from), p(...to), "#7281899c", 1, [4, 4]);
    } else {
      const extension = 0.72;
      for (const [i, x] of marksX.entries()) {
        line(p(x,-extension),p(x,length+extension), "#7281899c", 1, [4, 4]);
        axisBubble(axisLetter(i), p(x, -1.1));
      }
      for (const [i, y] of marksY.entries()) {
        line(p(-extension,y),p(width+extension,y), "#7281899c", 1, [4, 4]);
        axisBubble(String(i + 1), p(-1.1, y));
      }
    }
    if (visibility.architecture && model.massing) {
      polygon(model.footprint.map(point => p(...point)), fillColor("#617585", opacity / 340), "#9eb5c3b0", 1.2);
    } else if (visibility.architecture) {
      polygon(rect(-0.23, -0.23, width + 0.46, length + 0.46), fillColor("#617585", opacity / 340), "#9eb5c3b0", 1.2);
      polygon(rect(0.33, 0.33, width - 0.66, length - 0.66), null, "#65818e78", 0.75);
      const inner = [
        [[spanX + 0.38, spanY + 0.40], [2 * spanX - 0.38, spanY + 0.40]],
        [[spanX + 0.38, spanY + 0.62], [2 * spanX - 0.38, spanY + 0.62]],
      ];
      inner.forEach(pair => line(p(...pair[0]), p(...pair[1]), "#7b929c80", 1, [4, 3]));
    }
    const style = {
      slab: { fill: "#7f9ab020", edge: "#7e98aa78" },
      beam: { fill: "#ac664bc4", edge: "#ed9f7288" },
      wall: { fill: "#55b7a9dd", edge: "#89ddcdeb" },
      brace: { fill: "#70d6c63d", edge: "#85e0d3" },
      column: { fill: "#ffac72f0", edge: "#ffcaa1" },
    };
    const order = ["slab", "beam", "wall", "brace", "column"];
    let selectedPoints, anchor;
    for (const type of order) {
      items.filter(element => element.type === type).forEach(({ id, geometry }) => {
        let points, hitPoints;
        if (type === "brace") {
          const dx = geometry.end[0] - geometry.start[0], dy = geometry.end[1] - geometry.start[1];
          const reversed = dx < 0 || dy < 0;
          const offset = reversed ? -0.24 : 0.24;
          const foot = [geometry.start[0] + (dy ? offset : 0), geometry.start[1] + (dx ? offset : 0)];
          const head = [geometry.end[0] + (dy ? offset : 0), geometry.end[1] + (dx ? offset : 0)];
          const from = p(...foot), to = p(...head);
          points = screenStrip(from, to, 1.4);
          hitPoints = screenStrip(from, to, 3);
          line(from, to, style.brace.edge, 1.35, [5, 4]);
          anchor = id === selection ? { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 } : anchor;
        } else {
          const { x, y, width: w, length: h, polygon: outline } = geometry;
          points = outline ? outline.map(point => p(...point)) : rect(x, y, w, h);
          hitPoints = points;
          const cell = style[type];
          polygon(points, id === selection && type === "slab" ? "#ffac733d" : cell.fill, cell.edge, type === "column" ? 1.2 : 0.85);
          if (type === "column") {
            const center = p(x + w / 2, y + h / 2);
            hitPoints = pointsAround(center.x,center.y,Math.max(w*scale/2,5)).map(([px,py]) => ({ x:px,y:py }));
          }
          if (id === selection) anchor = outline ? p(...centerOfPolygon(outline)) : p(x + w / 2, y + h / 2);
        }
        if (id === selection) selectedPoints = points;
        hitZones.push({ id, points: hitPoints });
      });
    }
    if (!model.arcRise) {
      const yDim = length + 0.93;
      const xDim = width + 1.02;
      line(p(0, yDim), p(width, yDim), "#7b909c");
      line(p(xDim, 0), p(xDim, length), "#7b909c");
      marksX.forEach(x => line(p(x,yDim - 0.15), p(x,yDim + 0.15), "#8296a1"));
      marksY.forEach(y => line(p(xDim - 0.15,y), p(xDim + 0.15,y), "#8296a1"));
      marksX.slice(0, -1).forEach(x => label(fmt(spanX, 2), p(x + spanX/2, yDim + 0.38), "#a1b3bd"));
      marksY.slice(0, -1).forEach(y => label(fmt(spanY, 2), p(xDim + 0.27, y + spanY/2), "#a1b3bd", "left"));
    }
    if (selectedPoints) {
      polygon(selectedPoints, null, "#ffd4ab", 1.6);
      annotate(anchor, selection, size);
    }
  }

  function paint() {
    frame = undefined;
    if (!current) return;
    const size = resize();
    if (!size) return;
    ctx.clearRect(0, 0, size.width, size.height);
    hitZones = [];
    if (current.mode === "3d") paint3D(current, size);
    else paintPlan(current, size);
    drawAxes(current.mode === "2d");
  }

  function queue() {
    if (frame === undefined) frame = requestAnimationFrame(paint);
  }

  function update(view) { current = view; queue(); }
  function reset() { camera = { ...defaultCamera }; queue(); }
  function zoom(factor) { camera.zoom = clamp(camera.zoom * factor, 0.55, 2.65); queue(); }
  function move(x, y, pan = false) {
    if (current.mode === "2d" || pan) {
      camera.panX += x;
      camera.panY += y;
    } else {
      camera.azimuth += x * 0.009;
      camera.elevation = clamp(camera.elevation - y * 0.008, 0.16, 1.34);
    }
    queue();
  }
  new ResizeObserver(queue).observe(canvas);
  return { update, reset, zoom, move, pick };
}

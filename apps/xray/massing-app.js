import {updateAgents} from "./agents.js?v=13";
import { fmt, layerDefs } from "./model.js?v=13";
import { createViewer } from "./viewer.js?v=13";
import { layouts, massingLayout, planContour, readObjMassing } from "./massing-model.js?v=13";

const $ = key => document.getElementById(key);
const canvas = $("drawing");
const viewer = createViewer(canvas, $("mass-axes"));
const form = $("mass-inputs");
const controls = Array.from(form.querySelectorAll("input"));
const riseInput = $("contour-rise");
const contourEditor = $("contour-editor");
const layerControls = [...document.querySelectorAll("[data-mass-layer]")];
const buttons = new Map();
let mode = "3d";
let selectedLayout = "inner";
let selectedElement = null;
let schemes;
let contourDrag;
let dragScale;

for (const [id, layout] of Object.entries(layouts)) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = layout.title;
  button.addEventListener("click", () => { selectedLayout = id; selectedElement = null; draw(); });
  $("mass-layouts").append(button);
  buttons.set(id, button);
}

function dimensionsFromForm() {
  return Object.fromEntries(controls.map(input => [input.name, input.valueAsNumber]));
}

function drawContour(dimensions) {
  const outline = planContour(dimensions);
  const limit = Number(riseInput.max);
  const minX = outline.alongX ? 0 : -limit, minY = outline.alongX ? -limit : 0;
  dragScale = Math.min(174 / (dimensions.width - minX), 83 / (dimensions.depth - minY));
  const padX = (210 - (dimensions.width - minX) * dragScale) / 2;
  const padY = (113 - (dimensions.depth - minY) * dragScale) / 2;
  const project = ([x, y]) => [padX + (x - minX) * dragScale, padY + (y - minY) * dragScale];
  const path = points => points.map((point, i) => (i ? "L" : "M") + project(point).join(",")).join(" ");
  $("contour-outline").setAttribute("d", path(outline.footprint) + " Z");
  $("contour-arc").setAttribute("d", path(outline.front));
  const [start, end] = [outline.front[0], outline.front.at(-1)].map(project);
  const chord = $("contour-chord");
  chord.setAttribute("x1", start[0]);
  chord.setAttribute("y1", start[1]);
  chord.setAttribute("x2", end[0]);
  chord.setAttribute("y2", end[1]);
  const handle = $("contour-handle");
  const [hx, hy] = project(outline.handle);
  handle.setAttribute("cx", hx);
  handle.setAttribute("cy", hy);
  contourEditor.dataset.axis = outline.alongX ? "top" : "side";
  $("contour-value").value = fmt(outline.rise, 2) + " m";
  riseInput.setAttribute("aria-valuetext", fmt(outline.rise, 2) + " meters");
  $("contour-reset").disabled = outline.rise === 0;
}

function updateDimensions() {
  const dimensions = dimensionsFromForm();
  const valid = form.checkValidity() && dimensions.height / dimensions.stories >= 2;
  const assumptions = $("mass-assumptions");
  assumptions.textContent = valid ?
    "Equal story heights assumed · " + fmt(dimensions.height / dimensions.stories, 2) + " m/story" :
    "Width and depth: 4–40 m; total height: 2–24 m; stories: 1–6. Story height must be at least 2 m.";
  if (!valid) {updateAgents({options:{}});return;}
  const previousRise = riseInput.valueAsNumber;
  riseInput.max = Math.floor(Math.max(dimensions.width, dimensions.depth) * 5) / 20;
  riseInput.value = Math.min(previousRise, Number(riseInput.max));
  const mass = { ...dimensions, arcRise: riseInput.valueAsNumber };
  drawContour(mass);
  schemes = Object.fromEntries(Object.keys(layouts).map(id => [id, massingLayout(mass, id)]));
  selectedElement = null;
  draw();
}

function draw() {
  const model = schemes[selectedLayout]; updateAgents({options:schemes,id:selectedLayout,goal:$("mass-priority").value});
  const layout = layouts[selectedLayout];
  const visibility = Object.fromEntries(layerControls.map(input => [input.dataset.massLayer, input.checked]));
  const activeLevel = mode === "2d" ? 0 : "all";
  const items = model.elements.filter(element => visibility[element.type] && (activeLevel === "all" || element.level === activeLevel));
  const picked = items.find(element => element.id === selectedElement);
  selectedElement = picked?.id ?? null;
  $("mass-picked").textContent = picked ?
    layerDefs[picked.type].name + " proposal · Story " + (picked.level + 1) +
      (picked.span ? " · Centerline span " + fmt(picked.span, 2) + " m" : "") :
    "Colored elements: proposal";
  viewer.update({ model, items, selection: selectedElement, activeLevel, mode, visibility, opacity: 26 });
  for (const [id, button] of buttons) button.setAttribute("aria-pressed", String(id === selectedLayout));
  $("mass-effect").textContent = layout.detail +
    (model.arcRise ? " Columns along the arc follow the outline." : "");
  $("mass-check").textContent = layout.check + " The lateral structural system requires separate design.";
  $("mass-conflict").hidden = selectedLayout !== "inner" || $("mass-priority").value !== "clear";
  $("mass-view-label").textContent = mode === "3d" ? "3D · PROPOSAL" : "2D · TYPICAL FLOOR";
  $("mass-view-tip").textContent = mode === "3d" ? "Drag: rotate · Click: element details" : "Drag: pan · Click: element details";
  $("mass-3d").setAttribute("aria-pressed", String(mode === "3d"));
  $("mass-2d").setAttribute("aria-pressed", String(mode === "2d"));

  const arcFeedback = $("mass-arc-feedback");
  arcFeedback.hidden = model.arcRise === 0;
  arcFeedback.textContent = "The gap between the arc and the straight edge beam centerline reaches approximately " + fmt(model.edgeGap, 2) +
    " m. The slab edge support requires separate review.";
  const metrics = [
    ["Transverse span", item => item.maxTransverse - item.minTransverse < .001 ? fmt(item.maxTransverse, 1) + " m" :
      fmt(item.minTransverse, 1) + "–" + fmt(item.maxTransverse, 1) + " m"],
    ["Longest centerline span", item => fmt(item.maxBeam, 1) + " m"],
    ["Interior columns", item => item.interior],
    ["Total columns", item => item.columnsPerStory],
  ];
  const rows = metrics.map(([label, read]) => {
    const tr = document.createElement("tr");
    const heading = document.createElement("th");
    heading.scope = "row";
    heading.textContent = label;
    tr.append(heading);
    for (const [id, scheme] of Object.entries(schemes)) {
      const td = document.createElement("td");
      td.textContent = read(scheme);
      if (id === selectedLayout) td.classList.add("is-active");
      tr.append(td);
    }
    return tr;
  });
  $("mass-metrics").replaceChildren(...rows);
}

function importIfc(file) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./massing-worker.js?v=13", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }) => {
      worker.terminate();
      if (data.error) reject(new Error(data.error));
      else resolve(data.dimensions);
    };
    worker.onerror = () => { worker.terminate(); reject(new Error("The IFC reader could not start.")); };
    worker.postMessage(file);
  });
}

form.addEventListener("input", updateDimensions);
form.addEventListener("submit", event => event.preventDefault());
riseInput.addEventListener("input", updateDimensions);
$("contour-reset").addEventListener("click", () => { riseInput.value = 0; updateDimensions(); });

function contourPosition(event, axis) {
  const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(contourEditor.getScreenCTM().inverse());
  return axis === "top" ? point.y : point.x;
}

$("contour-handle").addEventListener("pointerdown", event => {
  if (event.button !== 0) return;
  const axis = contourEditor.dataset.axis;
  contourEditor.setPointerCapture(event.pointerId);
  contourDrag = { pointer: event.pointerId, axis, start: contourPosition(event, axis), rise: riseInput.valueAsNumber };
});
contourEditor.addEventListener("pointermove", event => {
  if (event.pointerId !== contourDrag?.pointer) return;
  const delta = (contourDrag.start - contourPosition(event, contourDrag.axis)) / dragScale;
  riseInput.value = Math.min(Number(riseInput.max), Math.max(0, Math.round((contourDrag.rise + delta) * 20) / 20));
  updateDimensions();
});
for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
  contourEditor.addEventListener(name, event => {
    if (event.pointerId === contourDrag?.pointer) contourDrag = null;
  });
}
$("mass-priority").addEventListener("change", event => {
  selectedLayout = event.target.value === "clear" ? "edge" : "inner";
  selectedElement = null;
  draw();
});
for (const input of layerControls) input.addEventListener("change", draw);

$("mass-file").addEventListener("change", async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  if (!file) return;
  input.disabled = true;
  const status = $("mass-file-status");
  status.textContent = "Reading massing geometry.";
  try {
    const filename = file.name.toLowerCase();
    let dimensions;
    if (filename.endsWith(".ifc")) dimensions = await importIfc(file);
    else if (filename.endsWith(".obj")) dimensions = readObjMassing(await file.text());
    else throw new Error("Choose an .obj or .ifc file.");
    const { width, depth, height } = dimensions;
    if (width < 4 || width > 40 || depth < 4 || depth > 40 || height < 2 || height > 24) {
      throw new Error("This pilot supports widths and depths of 4–40 m and heights of 2–24 m.");
    }
    for (const [key, value] of Object.entries(dimensions)) form.elements.namedItem(key).value = value.toFixed(3);
    const storyInput = form.elements.namedItem("stories");
    storyInput.value = Math.min(storyInput.valueAsNumber || 1, Math.floor(height / 2));
    riseInput.value = 0;
    status.textContent = file.name + " opened. Set the story count to match your design assumptions.";
    updateDimensions();
    viewer.reset();
  } catch (error) {
    status.textContent = error.message || "The massing could not be read.";
  } finally {
    input.disabled = false;
    input.value = "";
  }
});

for (const [id, name] of [["mass-3d", "3d"], ["mass-2d", "2d"]]) {
  $(id).addEventListener("click", () => { mode = name; selectedElement = null; viewer.reset(); draw(); });
}
$("mass-in").addEventListener("click", () => viewer.zoom(1.17));
$("mass-out").addEventListener("click", () => viewer.zoom(1 / 1.17));
$("mass-reset").addEventListener("click", viewer.reset);

let pointer;
canvas.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;
  canvas.setPointerCapture(event.pointerId);
  pointer = { x: event.clientX, y: event.clientY, moved: 0 };
});
canvas.addEventListener("pointermove", event => {
  if (!pointer) return;
  const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
  pointer = { x: event.clientX, y: event.clientY, moved: pointer.moved + Math.hypot(dx, dy) };
  viewer.move(dx, dy, event.shiftKey);
});
canvas.addEventListener("pointerup", event => {
  if (pointer && pointer.moved < 5) {
    const rect = canvas.getBoundingClientRect();
    selectedElement = viewer.pick(event.clientX - rect.left, event.clientY - rect.top);
    draw();
  }
  pointer = null;
});
canvas.addEventListener("pointercancel", () => { pointer = null; });

updateDimensions();

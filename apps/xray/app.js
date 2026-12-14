import { makeModel, eligibleElements, representative, fmt, isReference, layerDefs, structuralTypes, schemes, levels, storyHeight } from "./model.js?v=11";
import { createViewer } from "./viewer.js?v=11";

const icons = {
  cube: '<path d="m12 2 9 5.2v9.6L12 22l-9-5.2V7.2zM3.5 7.5 12 12l8.5-4.5M12 12v9.5"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  "circle-help": '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 1.1-1 1.7m0 3h.01"/>',
  building: '<path d="M3 21h18M5 21V7l8-4v18m0-13h6v13M8 9h2m-2 4h2m-2 4h2m6-5h1m-1 4h1"/>',
  sliders: '<path d="M4 6h4m4 0h8M4 12h9m4 0h3M4 18h3m4 0h9"/><circle cx="10" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  frame: '<path d="M3 4h18v3H3zm2 3v12m4-12v12m6-12v12m4-12v12M4 19h16"/>',
  steel: '<path d="M4 4h16v3h-6v10h6v3H4v-3h6V7H4z"/>',
  hybrid: '<path d="M4 4h16v4h-6v8h6v4H4v-4h6V8H4zM9 4v4m7 8v4"/>',
  compare: '<path d="M4 5h16v14H4zm8 0v14M7 9h2m-2 3h2m6-3h2m-2 3h2"/>',
  chevron: '<path d="m9 5 7 7-7 7"/>',
  ruler: '<path d="m3 16 13-13 5 5L8 21zm5-5 2 2m2-6 2 2m2-6 2 2"/>',
  scan: '<path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3M7 12h10m-5-5v10"/>',
  "floor-plan": '<path d="M3 4h18v16H3zm0 7h8m3-7v7h7m-11 1v8"/>',
  plus: '<path d="M12 5v14m-7-7h14"/>',
  minus: '<path d="M5 12h14"/>',
  focus: '<path d="M8 4H4v4m12-4h4v4m0 8v4h-4M4 16v4h4"/><circle cx="12" cy="12" r="2.5"/>',
  mouse: '<rect x="6" y="3" width="12" height="18" rx="6"/><path d="M12 6v4"/>',
  layers: '<path d="m3 8 9-5 9 5-9 5zm0 4 9 5 9-5m-18 4 9 5 9-5"/>',
  crosshair: '<circle cx="12" cy="12" r="7"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  "arrow-up-right": '<path d="M7 17 17 7M8 7h9v9"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
};

const icon = name => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
function paintIcons() { $$("[data-icon]:empty").forEach(node => node.innerHTML = icon(node.dataset.icon)); }
function swatch(type, className) {
  return '<i aria-hidden="true" class="' + className + ' ' + type + '" style="--swatch:' + layerDefs[type].color + '"></i>';
}

const state = {
  schemeId: "concrete",
  spanX: 6,
  spanY: 6,
  mode: "3d",
  level3D: "all",
  planLevel: 0,
  selection: "K-B2-1",
  visibility: Object.fromEntries(Object.keys(layerDefs).map(type => [type, true])),
  opacity: 20,
};
let model = makeModel(state.schemeId, state.spanX, state.spanY);
const activeLevel = () => state.mode === "2d" ? state.planLevel : state.level3D;
const reference = () => isReference(state.spanX, state.spanY);
const canvas = $("#drawing");
const viewer = createViewer(canvas, $("#axes"));
const elementSelect = $("#element-select");
const compareDialog = $("#compare-dialog");
const gridDialog = $("#grid-dialog");
const guideDialog = $("#guide-dialog");
const opacity = $("#opacity");
const displayNumber = value => value.toLocaleString("en-GB", { maximumFractionDigits: 1 });

$("#system-options").innerHTML = Object.entries(schemes).map(([id, scheme]) =>
  '<label class="system-card"><input type="radio" name="scheme" value="' + id + '"><span class="system-card-icon" data-icon="' + scheme.icon + '"></span><span class="system-copy"><strong>' + scheme.name + '</strong><small>' + scheme.short + '</small></span><span class="radio-mark" aria-hidden="true"></span></label>'
).join("");

$("#layer-options").innerHTML = Object.entries(layerDefs).map(([id, def]) =>
  '<label class="layer-row" data-layer="' + id + '">' + swatch(id, "layer-mark") + '<span>' + (def.plural ?? def.name) + '</span><input role="switch" type="checkbox" value="' + id + '"></label>'
).join("");

$("#level-buttons").innerHTML = [{id:"all", name:"All"}, ...levels].map(level =>
  '<button type="button" data-level="' + level.id + '" aria-pressed="false">' + level.name + '</button>'
).join("");

$("#typical-list").innerHTML = structuralTypes.map(type =>
  '<button type="button" data-typical="' + type + '" aria-pressed="false">' + swatch(type, "type-dot") + '<span>' + layerDefs[type].name + '</span><span class="typical-value"></span></button>'
).join("");

paintIcons();

function getSelected() {
  return model.elements.find(element => element.id === state.selection);
}

function updateViewer(items) {
  viewer.update({
    model, items, selection: state.selection, activeLevel: activeLevel(), mode: state.mode,
    visibility: state.visibility, opacity: state.opacity,
  });
}

function setSelection(id) {
  state.selection = id;
  render();
}

function renderSelection(items) {
  const selected = items.find(element => element.id === state.selection);
  if (!selected) state.selection = null;
  const detail = $("#selected-detail");
  if (selected) {
    const def = layerDefs[selected.type];
    const section = selected.section;
    const size = reference() ? section.label : "—";
    const sizeNote = reference() ? section.note : "Sizes are hidden for grids other than 6 × 6 m.";
    const facts = [
      ["System", model.scheme.name],
      ["Material", section.material],
      ["Floor", levels[selected.level].name],
      ["Location", selected.location],
      ...selected.facts,
    ];
    detail.innerHTML = '<div class="selection-meta"><span class="element-tag">' + swatch(selected.type,"type-dot") + def.name + '</span><span class="element-id">' + selected.id + '</span></div>' +
      '<div class="size-box"><div class="eyebrow">PRELIMINARY SIZE</div><div class="size-value">' + size + '</div><div class="size-note">' + sizeNote + '</div></div>' +
      '<dl class="facts">' + facts.map(([key,value]) => '<div><dt>' + key + '</dt><dd>' + value + '</dd></div>').join("") + '</dl>';
  } else {
    detail.innerHTML = '<div class="empty-detail"><strong>' + (items.length ? "Select an element" : "No visible structural elements") + '</strong>' +
      (items.length ? "Click an element in the model or choose its ID from the list." : "Enable a structural layer to see its elements.") + '</div>';
  }
  if (elementSelect.options.length !== items.length + 1 || [...elementSelect.options].slice(1).some((option,i) => option.value !== items[i].id)) {
    elementSelect.replaceChildren(new Option("Select an element", ""));
    for (const element of items) {
      elementSelect.add(new Option(element.id + " · " + layerDefs[element.type].name + " · " + levels[element.level].name, element.id));
    }
  }
  elementSelect.value = state.selection ?? "";
  elementSelect.disabled = !items.length;
  for (const button of $$("[data-typical]")) {
    const type = button.dataset.typical;
    const section = model.scheme.sections[type];
    const schemeHasBrace = Boolean(model.scheme.sections.brace);
    button.hidden = type === "brace" && !schemeHasBrace;
    button.disabled = !section || !state.visibility[type];
    button.setAttribute("aria-pressed", String(selected?.type === type));
    button.querySelector(".typical-value").textContent = section
      ? reference() ? section.label : "—"
      : "Not present";
  }
  $("#typical-caption").textContent = reference() ? "Sample scenario · 6 × 6 m grid" : "Preliminary sizes apply to the 6 × 6 m reference grid.";
}

function render() {
  const level = activeLevel();
  const items = eligibleElements(model, level, state.visibility);
  renderSelection(items);
  $$('input[name="scheme"]').forEach(input => {
    input.checked = input.value === state.schemeId;
    input.closest("label").classList.toggle("active", input.checked);
  });
  $$("[data-layer]").forEach(label => {
    const type = label.dataset.layer;
    const available = type === "architecture" || Boolean(model.scheme.sections[type]);
    label.classList.toggle("unavailable", !available);
    const input = label.querySelector("input");
    input.checked = available && state.visibility[type];
    input.disabled = !available;
    label.hidden = type === "brace" && !available;
  });
  opacity.disabled = !state.visibility.architecture;
  opacity.value = state.opacity;
  opacity.style.setProperty("--range", state.opacity + "%");
  $("#opacity-box").classList.toggle("inactive", opacity.disabled);
  $("#opacity-value").value = state.opacity + "%";
  $$("[data-view]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.view === state.mode)));
  $$("[data-level]").forEach(button => {
    button.setAttribute("aria-pressed", String(String(level) === button.dataset.level));
    button.disabled = button.dataset.level === "all" && state.mode === "2d";
  });
  $("#level-height").textContent = level === "all" ? "3 FLOORS · 10.80 m" : fmt(levels[level].elevation,2) + "–" + fmt(levels[level].elevation + storyHeight,2) + " m";
  $("#viewport-label").textContent = state.mode === "3d" ? "3D MODEL" : "2D PLAN · " + levels[level].name.toLocaleUpperCase("en-GB");
  $("#view-tip span:last-child").textContent = state.mode === "3d" ? "Drag: rotate · Click: select" : "Drag: pan · Click: select";
  $("#sample-meta").textContent = "3 floors · " + displayNumber(model.width) + " × " + displayNumber(model.length) + " m";
  $("#active-scheme").textContent = model.scheme.name;
  $("#visible-count").textContent = items.length + " visible elements";
  updateViewer(items);
}

function changeScheme(id) {
  const selected = getSelected();
  state.schemeId = id;
  model = makeModel(id, state.spanX, state.spanY);
  const same = model.elements.find(element => element.id === selected?.id);
  const fallback = selected && representative(eligibleElements(model, activeLevel(), state.visibility), selected.type, activeLevel());
  const column = representative(eligibleElements(model, activeLevel(), state.visibility), "column", activeLevel());
  if (selected) state.selection = (same ?? fallback ?? column)?.id;
  render();
}

function changeLevel(level) {
  const old = getSelected();
  if (state.mode === "3d") state.level3D = level;
  else state.planLevel = level;
  if (old && level !== "all") state.selection = old.id.replace(/-[123]$/, "-" + (level + 1));
  viewer.reset();
  render();
}

function changeView(mode) {
  if (state.mode === mode) return;
  const old = getSelected();
  if (mode === "2d") state.planLevel = old?.level ?? (state.level3D === "all" ? state.planLevel : state.level3D);
  if (mode === "3d" && state.level3D !== "all") state.level3D = state.planLevel;
  state.mode = mode;
  viewer.reset();
  render();
}

function openComparison() {
  const entries = Object.entries(schemes);
  const table = (value, id) => '<td' + (id === state.schemeId ? ' class="current-scheme"' : '') + '>' + value + '</td>';
  const rows = [
    ["System configuration", scheme => scheme.description],
    ["Lateral stability", scheme => scheme.lateral],
    ...structuralTypes.map(type => [layerDefs[type].name, scheme => scheme.sections[type] ? (reference() ? scheme.sections[type].label : "—") : "Not present"]),
  ];
  $("#compare-caption").textContent = reference()
    ? "Elements and illustrative preliminary sizes for three structural scenarios on the same 6 × 6 m grid."
    : "System configurations for the current grid. Return to the 6 × 6 m reference to view illustrative preliminary sizes.";
  $("#comparison").innerHTML = '<table><thead><tr><th scope="col">Property</th>' +
    entries.map(([id,scheme]) => '<th scope="col"' + (id === state.schemeId ? ' class="current-scheme"' : '') + '>' + scheme.name + '</th>').join("") +
    '</tr></thead><tbody>' + rows.map(([title,getValue]) => '<tr><th scope="row">' + title + '</th>' +
      entries.map(([id, scheme]) => table(getValue(scheme),id)).join("") + '</tr>').join("") +
    '</tbody><tfoot><tr><td></td>' + entries.map(([id]) => table(id === state.schemeId ? '<span>Selected system</span>' :
      '<button type="button" class="secondary-button" data-compare-scheme="' + id + '">Show in model</button>',id)).join("") + '</tr></tfoot></table>';
  compareDialog.showModal();
}

function applySpans(x, y) {
  state.spanX = x;
  state.spanY = y;
  model = makeModel(state.schemeId, x, y);
  viewer.reset();
  render();
  gridDialog.close();
}

$("#system-options").addEventListener("change", event => changeScheme(event.target.value));
$("#layer-options").addEventListener("change", event => {
  state.visibility[event.target.value] = event.target.checked;
  render();
});
opacity.addEventListener("input", () => {
  state.opacity = Number(opacity.value);
  opacity.style.setProperty("--range", state.opacity + "%");
  $("#opacity-value").value = state.opacity + "%";
  updateViewer(eligibleElements(model, activeLevel(), state.visibility));
});
elementSelect.addEventListener("change", () => setSelection(elementSelect.value || null));

$$("[data-view]").forEach(button => button.addEventListener("click", () => changeView(button.dataset.view)));
$$("[data-level]").forEach(button => button.addEventListener("click", () => changeLevel(button.dataset.level === "all" ? "all" : Number(button.dataset.level))));
$$("[data-typical]").forEach(button => button.addEventListener("click", () => {
  const level = activeLevel() === "all" ? getSelected()?.level ?? "all" : activeLevel();
  const target = representative(model.elements, button.dataset.typical, level);
  if (target) setSelection(target.id);
}));

$("#open-guide").addEventListener("click", () => guideDialog.showModal());
$("#open-method").addEventListener("click", () => guideDialog.showModal());
$("#open-compare").addEventListener("click", openComparison);
$("#open-grid").addEventListener("click", () => {
  $("#span-x").value = state.spanX;
  $("#span-y").value = state.spanY;
  gridDialog.showModal();
});
$$(".close-dialog").forEach(button => button.addEventListener("click", () => button.closest("dialog").close()));
compareDialog.addEventListener("click", event => {
  const id = event.target.dataset.compareScheme;
  if (!id) return;
  changeScheme(id);
  compareDialog.close();
});
$("#grid-form").addEventListener("submit", event => {
  event.preventDefault();
  applySpans($("#span-x").valueAsNumber, $("#span-y").valueAsNumber);
});
$("#grid-reference").addEventListener("click", () => applySpans(6, 6));

$("#zoom-in").addEventListener("click", () => viewer.zoom(1.2));
$("#zoom-out").addEventListener("click", () => viewer.zoom(1 / 1.2));
$("#reset-camera").addEventListener("click", viewer.reset);

function hit(event) {
  const rect = canvas.getBoundingClientRect();
  return viewer.pick(event.clientX - rect.left, event.clientY - rect.top);
}
let gesture;
canvas.addEventListener("pointerdown", event => {
  if (gesture || event.button !== 0) return;
  canvas.setPointerCapture(event.pointerId);
  gesture = {
    id: event.pointerId, originX: event.clientX, originY: event.clientY,
    x: event.clientX, y: event.clientY, drag: false,
  };
});
canvas.addEventListener("pointermove", event => {
  if (!gesture) {
    canvas.classList.toggle("pickable", !!hit(event));
    return;
  }
  if (gesture.id !== event.pointerId) return;
  const { clientX: x, clientY: y } = event;
  if (!gesture.drag && Math.hypot(x - gesture.originX, y - gesture.originY) > 4) {
    gesture.drag = true;
    canvas.classList.remove("pickable");
    canvas.classList.add("dragging");
  }
  if (gesture.drag) viewer.move(x - gesture.x, y - gesture.y, event.shiftKey);
  Object.assign(gesture, { x, y });
});
canvas.addEventListener("pointerup", event => {
  if (gesture?.id !== event.pointerId) return;
  if (!gesture.drag) setSelection(hit(event));
  gesture = null;
  canvas.classList.remove("dragging");
});
canvas.addEventListener("lostpointercapture", () => {
  gesture = null;
  canvas.classList.remove("dragging");
});
canvas.addEventListener("keydown", event => {
  const directions = {ArrowLeft: [-20,0], ArrowRight: [20,0], ArrowUp: [0,-16], ArrowDown: [0,16]};
  if (event.key in directions) viewer.move(...directions[event.key], event.shiftKey);
  else if (event.key === "+" || event.key === "=") viewer.zoom(1.2);
  else if (event.key === "-") viewer.zoom(1 / 1.2);
  else if (event.key === "0") viewer.reset();
  else return;
  event.preventDefault();
});

render();

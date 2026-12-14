import {updateAgents} from "./agents.js?v=14";
import { buildPlan, describeLevels, buildSystem } from "./ifc-pilot.js?v=6";
import { createIfcViewer } from "./ifc-viewer.js?v=7";
import { createCanvasIfcViewer } from "./ifc-canvas-viewer.js?v=13";
import { loadProject } from "./demo.js?v=13";
import { traceSlabs, designRoofs, designGeometry, designOptions } from "./ifc-design.js?v=14.1";
import { reviewModel } from "./ifc-review.js?v=6";

const $ = selector => document.querySelector(selector);
const input = $("#model-file");
const importCard = $("#import-card");
const state = {
  model: null, viewer: null, mode: "3d", plans: new Map(), pairs: [], levels: [],
  scope: "design", design:null, designMode:"3d", designFocus:false, review: null, reviewSelection: null,
  pair: null, planKey: null, candidates: [], focused: true, selection: null, loading: false, worker: null,
};
const fmt = (number, decimals = 2) => new Intl.NumberFormat("en-US", { minimumFractionDigits: decimals,maximumFractionDigits: decimals }).format(number);
const name = type => ({column:"Column candidate",wall:"Shear-wall candidate",beam:"Beam axis",slab:"Slab region"})[type];
const levelLabel = level => level.name + " · " + (level.elevation > 0 ? "+" : "") + fmt(level.elevation) + " m";

function element(tag, value, className) {
  const item = document.createElement(tag);
  if (value != null) item.textContent = value;
  if (className) item.className = className;
  return item;
}
function addFacts(parent, rows) {
  parent.replaceChildren();
  for (const [key, value] of rows) {
    const row = element("p");
    row.append(element("span",key),element("strong",value));
    parent.append(row);
  }
}

function process(file) {
  const status = $("#import-status");
  importCard.hidden = false;
  importCard.classList.remove("dragging");
  if (state.loading) return;
  if (!file.name.toLowerCase().endsWith(".ifc")) {
    status.textContent = "Select a file with the .ifc extension.";
    return;
  }
  state.loading = true;
  $("#choose-file").disabled = true;
  $("#change-file").disabled = true;
  status.textContent = "Opening the IFC reader.";
  const worker = new Worker(new URL("./ifc-worker.js?v=13", import.meta.url), { type: "module" });
  state.worker = worker;
  function finish(error) {
    worker.terminate();
    state.worker = null;
    state.loading = false;
    $("#choose-file").disabled = false;
    $("#change-file").disabled = false;
    if (error) {
      importCard.hidden = false;
      status.textContent = error;
    }
  }
  worker.addEventListener("message", ({ data }) => {
    if (data.type === "progress") status.textContent = data.text;
    if (data.type === "error") finish(data.text);
    if (data.type !== "model") return;
    try {
      accept(file.name, data.model);
      finish();
    } catch (error) {
      finish(error.message || "Could not initialize the viewer.");
    }
  });
  worker.addEventListener("error", () => finish("Could not initialize the IFC reader. Reload the page and try again."));
  worker.postMessage(file);
}

function accept(fileName, model, isProject = false) {
  if (!state.viewer) {
    const canvas = $("#ifc-canvas");
    const stage = $("#pilot-stage");
    const probe = document.createElement("canvas");
    const supported = probe.getContext("webgl2");
    if (supported) {
      supported.getExtension("WEBGL_lose_context")?.loseContext();
      try {
        state.viewer = createIfcViewer(canvas, stage, setSelection);
      } catch {
        canvas.replaceWith(canvas.cloneNode());
      }
    }
    state.viewer ??= createCanvasIfcViewer($("#ifc-canvas"), stage, setSelection);
  }
  state.model = model;
  state.scope = "design";
  state.designMode = "3d";
  state.designFocus = true;
  state.review = reviewModel(model);
  state.reviewSelection = state.review.clusters[0]?.id ?? null;
  prepareReview();
  state.levels = describeLevels(model);
  const usable = state.levels.filter(level => level.area > 0.10);
  state.plans = new Map();
  prepareDesign();
  state.pairs = [];
  state.mode = "3d";
  for (const [i, lower] of usable.entries()) {
    for (const upper of usable.slice(i+1)) {
      if (upper.elevation - lower.elevation < 1.80) continue;
      state.pairs.push({ lower, upper, id: lower.key + ":" + upper.key, adjacent: state.levels.indexOf(upper) - state.levels.indexOf(lower) === 1 });
    }
  }
  state.pairs.sort((a,b) => Number(b.adjacent) - Number(a.adjacent) ||
    Math.min(b.lower.area,b.upper.area) - Math.min(a.lower.area,a.upper.area) ||
    a.lower.elevation - b.lower.elevation);
  state.planKey = usable[0]?.key ?? null;
  const select = $("#pair");
  select.replaceChildren();
  for (const pair of state.pairs) select.add(new Option(pair.lower.name + " / " + pair.upper.name, pair.id));
  if (!state.pairs.length) select.add(new Option("No suitable level pair found", ""));
  select.disabled = !state.pairs.length;
  const displayName = fileName.replace(/\.ifc$/i, "").replace(/\.ifc$/i, "");
  $("#file-name").textContent = displayName;
  $("#project-heading").textContent = isProject ? "Demo pavilion" : "X-Ray in your model";
  $("#project-description").textContent = isProject ?
    "Generate structural options from architectural geometry and compare their spatial impact." :
    "Explore the relationship between roofs, supports and space in your IFC model.";
  $("#source-label").textContent = isProject ? "Synthetic geometry" : "Processed locally in your browser";
  $("#return-project").hidden = isProject;
  $("#model-summary").textContent = model.schema + " · " + state.levels.length + " model levels";
  const cnt = model.counts;
  const columns = model.elements.filter(element => element.visible && element.type === "IFCCOLUMN").length;
  const beams = model.elements.filter(element => element.visible && element.type === "IFCBEAM").length;
  addFacts($("#model-facts"), [
    ["IFC wall", cnt.IFCWALL + cnt.IFCWALLSTANDARDCASE],
    ["IFC slab", cnt.IFCSLAB],
    ["IFC column / beam", cnt.IFCCOLUMN + " / " + cnt.IFCBEAM],
    ["IFC grid system", model.gridCount || "Not exported"],
  ]);
  const inventoryNote = $("#ifc-inventory-note");
  inventoryNote.textContent = columns !== cnt.IFCCOLUMN || beams !== cnt.IFCBEAM ?
    "Displayable columns / beams: " + columns + " / " + beams + "." :
    columns === 0 ? "This file contains no IFC column records. If the model has columns, check its IFC type mapping." : "";
  inventoryNote.hidden = !inventoryNote.textContent;
  $("#geometry-count").textContent = model.elements.filter(geometry => geometry.visible).length + " displayable IFC elements";
  importCard.hidden = true;
  $("#pilot-workspace").hidden = false;
  $("#scope-tabs").hidden = false;
  $("#change-file").hidden = false;
  $("#view-2d").disabled = !usable.length;
  state.viewer.load(model);
  applyPair(state.pairs[0]?.id);
}

function getPlan(level) {
  if (!level) return null;
  if (!state.plans.has(level.key)) state.plans.set(level.key, buildPlan(state.model, level));
  return state.plans.get(level.key);
}

function applyPair(id) {
  state.pair = state.pairs.find(pair => pair.id === id);
  if (state.pair) {
    const {lower, upper} = state.pair;
    state.planKey = upper.key;
    state.candidates = buildSystem(getPlan(lower), getPlan(upper));
    const dz = upper.elevation - lower.elevation;
    $("#pair-note").textContent = "Level difference " + fmt(dz) + " m · " +
      (state.model.gridCount ? "Wall and slab matching" : "No grid data; wall and slab footprints were used.");
  } else {
    state.candidates = [];
    $("#pair-note").textContent = "Two levels with slab geometry are required to generate candidates.";
  }
  state.selection = state.candidates.find(candidate => candidate.kind === "beam")?.id ?? state.candidates[0]?.id ?? null;
  for (const kind of ["column","wall","beam","slab"]) {
    $("#"+kind+"-total").textContent = state.candidates.filter(candidate => candidate.kind === kind).length;
  }
  const area = state.candidates.reduce((running,item)=>running+(item.area??0),0);
  $("#system-scope").textContent = area ?
    "At the upper level: "+fmt(area,1)+" m² of local scheme area. Review the remaining slab areas separately." :
    "No enclosed slab region was found for this level pair.";
  render(true);
}

function settings() {
  return {
    arch: $("#show-arch").checked,
    existing: $("#show-existing").checked,
    column: $("#show-columns").checked,
    wall: $("#show-walls").checked,
    beam: $("#show-beams").checked,
    slab: $("#show-slabs").checked,
    opacity: Number($("#pilot-opacity").value) / 100,
  };
}

function updateDetails(visible, live) {
  const items = visible.filter(candidate => live[candidate.kind]);
  const select = $("#candidate-select");
  const detail = $("#candidate-detail");
  if (!items.some(item => item.id === state.selection)) state.selection = null;
  const currentValue = select.value;
  if (select.options.length !== items.length + 1 || items.some((item, i) => select.options[i+1]?.value !== item.id)) {
    select.replaceChildren(new Option("Select a candidate", ""));
    items.forEach(candidate => select.add(new Option(candidate.id + " · " + name(candidate.kind), candidate.id)));
  }
  const chosenValue = state.selection || "";
  if (currentValue !== chosenValue || select.value !== chosenValue) select.value = chosenValue;
  select.disabled = !items.length;
  const candidate = items.find(item => item.id === state.selection);
  detail.replaceChildren();
  if (!candidate) {
    const text = !state.candidates.length ? "No candidates were found for this level pair. Try another pair." :
      items.length ? "Click a marker in the model or select a candidate from the list." : "Enable a layer to see candidates.";
    detail.append(element("div",text,"empty-detail"));
    return;
  }
  const badge = element("div",null,"size-box");
  badge.append(element("div", name(candidate.kind), "eyebrow"),element("div",candidate.id,"size-value"));
  const horizontal = candidate.kind==="beam" || candidate.kind==="slab";
  const note = {
    wall:"Architectural wall footprints overlapping on two levels",
    column:candidate.aligned ? "Aligned walls found on two levels" : "Review continuity to the lower level",
    beam:"Axis connecting two vertical support candidates",
    slab:"Region enclosed by supporting edges on the upper level",
  }[candidate.kind];
  badge.append(element("div",note,"size-note"));
  const pair=state.pair;
  const data=[["Upper level",levelLabel(pair.upper)]];
  if (!horizontal) data.unshift(["Lower level",levelLabel(pair.lower)]);
  if (candidate.kind==="beam") {
    data.push(["Axis span",fmt(candidate.length)+" m"],["Ends",candidate.supports.join(" · ")]);
  } else if (candidate.kind==="slab") {
    data.push(["Area",fmt(candidate.area)+" m²"],["Edges",candidate.supports.join(" · ")]);
  } else {
    data.push(["Slab footprint","On both levels"],
      ["Basis",candidate.kind==="wall" ? "Overlapping walls" : candidate.baseName+" · wall footprint"],
      ["IFC walls",candidate.matched.map(id=>"#"+id).join(", ")]);
    if (candidate.length) data.push(["Overlapping footprint",fmt(candidate.length)+" m"]);
  }
  data.push(["Section","Schematic representation"]);
  const rowList = element("dl",null,"facts");
  for (const [key, value] of data) {
    const row = element("div");
    row.append(element("dt",key),element("dd",value));
    rowList.append(row);
  }
  detail.append(badge,rowList);
}

function prepareDesign() {
  const roofs=designRoofs(state.model);
  state.design={roofs, roof:roofs[0], base:null, concepts:{}, selected:null};
  $("#design-roof").replaceChildren(...roofs.map(roof=>new Option(roof.label+" · IFC #"+roof.key,String(roof.key))));
  $("#design-roof").disabled=!roofs.length;
  $("#design-goal").value="clear";
  chooseRoof(roofs[0]);
}

function chooseRoof(roof) {
  state.design.roof=roof;
  const levels=roof ? state.levels.filter(level=>level.elevation<roof.bounds[1]-.35).reverse() : [];
  $("#design-base").replaceChildren(...levels.map(level=>new Option(levelLabel(level),String(level.key))));
  $("#design-base").disabled=!levels.length;
  const closest=levels.find(level=>level.area>.10) ?? levels[0];
  if (closest) $("#design-base").value=String(closest.key);
  chooseBase(closest);
}

function chooseBase(base) {
  const design=state.design;
  design.base=base;
  design.concepts=base ? designGeometry(design.roof,base.elevation,getPlan(base)) : {};
  if(base)traceSlabs(state.model,design.roof,design.concepts);
  design.selected=design.concepts[design.selected]?design.selected:Object.keys(design.concepts)[0];
  const switches=$("#design-switches");
  switches.replaceChildren();
  for(const [id,scheme] of Object.entries(designOptions)) {
    const option=design.concepts[id];
    const button=element("button",scheme.name);
    button.type="button";
    button.dataset.id=id;
    button.disabled=!option;
    button.append(element("small",option?(option.interior?option.interior+" interior":"Open centre")+" · "+option.supports.filter(p=>!p.inPlan).length+" outside slab":"No continuous layout"));
    if(!option)button.title="Check the roof, sampled strips and lower level.";
    button.addEventListener("click",()=>{design.selected=id;state.designMode="3d";state.designFocus=true;render(true);});
    switches.append(button);
  }
}

function drawMetrics(concepts, selected) {
  const parent=$("#design-metrics");
  parent.replaceChildren();
  const table=element("table");
  table.setAttribute("aria-label","Compare design options");
  const head=element("thead");
  const heading=element("tr");
  heading.append(element("th",""));
  const options=[concepts[selected]];
  for(const concept of options){
    const col=element("th","Selected",concept.id===selected?"is-active":null);
    col.scope="col";
    heading.append(col);
  }
  head.append(heading);
  const body=element("tbody");
  const metrics=[
    ["Max. plan run",item=>fmt(item.span,1)+" m"],
    ["Internal / total supports",item=>item.interior+" / "+item.supports.length],
    ["Within the slab footprint",item=>item.supports.filter(p=>p.inPlan).length+"/"+item.supports.length],
  ];
  for(const [label,get] of metrics){
    const tr=element("tr");
    const row=element("th",label);
    row.scope="row";
    tr.append(row);
    for(const item of options)tr.append(element("td",get(item),item.id===selected?"is-active":null));
    body.append(tr);
  }
  table.append(head,body);
  parent.append(table);
}

function renderDesign(reset) {
  const design=state.design;
  const concept=design.concepts[design.selected];
  $("#chosen-name").textContent=concept?.label??"";
  $("#proposal-note").textContent=Object.keys(design.concepts).length+" of 8 layouts generated · Select a system for a 3D roof study. Outside slab counts refer to the selected level. Bearing is unverified.";
  const matrix=element("table");
  const header=element("tr");
  for(const title of ["System","Max. plan run","Interior / total","Outside slab","Near openings","Architectural impact","Review before selection"])header.append(element("th",title));
  matrix.append(header);
  for(const v of Object.values(design.concepts)){
    const row=element("tr");
    if(v===concept)row.className="chosen";
    for(const value of [v.label,fmt(v.span,1)+" m",v.interior+" / "+v.supports.length,String(v.supports.filter(p=>!p.inPlan).length),String(v.supports.filter(p=>p.nearOpening).length),designOptions[v.id].effect,v.check])row.append(element("td",value));
    matrix.append(row);
  }
  $("#comparison").replaceChildren(matrix,element("p","Plan runs measure sampled roof strips, radial arms or concrete half-bays. They are not verified structural spans. Shell contours represent a skin study."));
  updateAgents({options:design.concepts,id:design.selected,goal:$("#design-goal").value,geometry:[$("#design-roof"),$("#design-base")].map(s=>s.selectedOptions[0]?.textContent).concat(concept?.trace).join(" · ")});
  const missing=$("#design-empty");
  missing.hidden=!!concept;
  missing.textContent=design.roof ?
    "No continuous scheme could be generated for this roof and lower-level pair. Check the roof surface and level." :
    "No readable roof or upper slab surface was found in this IFC.";
  $("#design-result").hidden=!concept;
  $("#pilot-levels").hidden=true;
  $("#map-axis").hidden=state.designMode!=="2d";
  $("#view-2d").disabled=!design.base;
  $("#view-2d").setAttribute("aria-pressed",String(state.designMode==="2d"));
  $("#view-3d").setAttribute("aria-pressed",String(state.designMode==="3d"));
  $("#pilot-view-label").textContent=state.designMode==="3d" ? "3D · STRUCTURAL OPTIONS" : "2D · SUPPORT LAYOUT";
  $("#pilot-tip").textContent=state.designMode==="3d"?"Drag to orbit":"Drag to pan";
  $("#scheme-view-status").textContent=concept ? "Turquoise: roof · Orange: support candidate" : "IFC model";
  if(concept){
    const scheme=designOptions[concept.id];
    for(const button of $("#design-switches").children)
      button.setAttribute("aria-pressed",String(button.dataset.id===concept.id));
    $("#design-path").replaceChildren(...scheme.path.map(value=>element("li",value)));
    $("#design-effect").textContent=scheme.effect;
    $("#design-check").textContent=scheme.check;
    const collision=concept.interior>0 && $("#design-goal").value==="clear";
    $("#design-choice-warning").hidden=!collision;
    $("#design-choice-warning").textContent="This option conflicts with the preference to keep the central space clear.";
    const misses=concept.supports.filter(s=>!s.inPlan).length;
    const openings=concept.supports.filter(s=>s.nearOpening).length;
    const notes=[];
    if(misses)notes.push(misses+" support candidates lie outside the lower slab footprint. Resolve the substructure or support positions separately.");
    if(openings)notes.push(openings+" candidates are near an architectural opening. Check entrances and circulation.");
    if(!notes.length)notes.push("Candidates fall within the lower slab footprint. Review vertical continuity separately.");
    $("#design-site-warning").textContent=concept.trace+" "+notes.join(" ");
    $("#design-focus").textContent=state.designFocus?"Show entire model":"Focus on roof";
    drawMetrics(design.concepts,concept.id);
  }
  const plan=state.designMode==="2d"?getPlan(design.base):null;
  state.viewer.update({mode:state.designMode,plan,candidates:[],elevations:null,focus:false,
    concept,conceptFocus:state.designFocus,reset});
  state.viewer.setLayers(settings());
}

function prepareReview() {
  const { frames, raised, clusters, columns, analytical } = state.review;
  $("#review-data").textContent = frames+" IFC beams and "+columns+" IFC columns. "+raised+
    " beams extend to upper levels.";
  const facts = analytical ? [
    ["IFC analytical model",analytical.models],
    ["Analytical connection",analytical.connections],
    ["IFC footing / pile",analytical.footing],
  ] : [["Analytical record","Not counted in this preview"]];
  addFacts($("#review-evidence"),facts);
  const controls=$("#review-options");
  controls.replaceChildren();
  for (const group of clusters) {
    const button=element("button",group.id+" · "+group.members.length+" beams");
    button.type="button";
    button.dataset.id=group.id;
    button.addEventListener("click",()=>{
      state.reviewSelection=group.id;
      render();
    });
    controls.append(button);
  }
  $("#review-source").hidden=!clusters.length;
  $("#review-advice").textContent=clusters.length ?
    "First establish the rib support positions. If arch action is explored, compare supports transferring horizontal thrust to the substructure with a tie connecting the feet. Review support and tie positions alongside entrance openings." :
    "Define supports and vertical structural lines on the architectural plan, then test the load path in an analytical model.";
}

function renderReview(reset) {
  const group=state.review.clusters.find(item=>item.id===state.reviewSelection);
  for (const button of $("#review-options").children) {
    button.setAttribute("aria-pressed",String(button.dataset.id===state.reviewSelection));
  }
  if (group) {
    const feet=group.feet.map(point=>point.y);
    const low=Math.min(...feet), high=Math.max(...feet);
    const lowerNote=high-low<0.10 ?
      "Geometric lower ends are approximately at "+fmt(low)+" m. Review the common support line relative to entrances." :
      "Geometric lower-end elevations: "+fmt(low)+"–"+fmt(high)+" m. Distinguish intermediate connections from supports at the lower ends.";
    $("#review-current").textContent=fmt(group.y)+" m: "+group.members.length+
      " beam upper-end regions. "+lowerNote+" Yellow rings mark the lower ends.";
  } else {
    $("#review-current").textContent="No geometrically grouped upper ends were found in this model.";
  }
  $("#pilot-levels").hidden=true;
  $("#map-axis").hidden=true;
  $("#pilot-view-label").textContent="3D · WHOLE BUILDING";
  $("#pilot-tip").textContent="Drag to orbit";
  $("#scheme-view-status").textContent="Geometric observation";
  const review=state.review.clusters.map(item=>({...item,active:item.id===state.reviewSelection}));
  state.viewer.update({mode:"3d",plan:null,candidates:[],elevations:null,selected:null,focus:false,review,reset});
  state.viewer.setLayers(settings());
}

function render(reset = false) {
  const overview=state.scope==="review";
  const designing=state.scope==="design"; document.getElementById("agents").hidden=!designing;
  $("#design-scope").setAttribute("aria-pressed",String(designing));
  $("#review-scope").setAttribute("aria-pressed",String(overview));
  $("#local-scope").setAttribute("aria-pressed",String(state.scope==="local"));
  $("#inspector-heading").textContent=designing?"Design implications":overview?"Engineering feedback":"Structural system proposal";
  $("#review-panel").hidden=!overview;
  $("#local-panel").hidden=overview||designing;
  $("#pair-controls").hidden=overview||designing;
  $("#proposals").hidden=!designing;$("#design-panel").hidden=!designing;
  $("#design-controls").hidden=!designing;
  $("#local-view-toggle").hidden=overview;
  document.querySelectorAll("[data-local-layer]").forEach(row=>{row.hidden=overview||designing;});
  $("#scope-notice").textContent=designing ?
    "Options are preliminary layouts derived from architectural geometry. Spans are geometric measurements. Sections, foundations, deflection and stability require engineering analysis." : overview ?
    "IFC geometry supports exploration of layouts and support options. Load paths and member sizes require an analytical model." :
    "The scheme covers part of the selected level pair. Load transfer, lateral stability, foundation continuity and member sizes require engineering design.";
  if (designing) {
    renderDesign(reset);
    return;
  }
  if (overview) {
    renderReview(reset);
    return;
  }
  const usable = state.levels.filter(level => level.area > 0.10);
  const planLevels = state.pair ? [state.pair.lower,state.pair.upper] : usable;
  const level = planLevels.find(level => level.key === state.planKey) ?? planLevels[0];
  const plan = state.mode === "2d" ? getPlan(level) : null;
  const isLower = !!plan && level.key === state.pair?.lower.key;
  const items = isLower ? state.candidates.filter(item=>item.kind==="column" || item.kind==="wall") : state.candidates;
  const layers = settings();
  updateDetails(items,layers);
  $("#focus-scheme").disabled = !items.length;
  $("#focus-scheme").textContent = state.focused && items.length ? "Show entire model" : "Focus on system";
  $("#scheme-view-status").textContent = isLower ? "Beam and slab scheme at the upper level" : "Concrete X-Ray scheme";
  $("#view-2d").disabled=!level;
  $("#view-2d").setAttribute("aria-pressed", String(state.mode === "2d"));
  $("#view-3d").setAttribute("aria-pressed", String(state.mode === "3d"));
  $("#pilot-levels").hidden = state.mode !== "2d";
  const levelButtons = $("#pilot-level-buttons");
  if (Array.from(levelButtons.children).map(node => node.dataset.key).join(",") !== planLevels.map(item => item.key).join(",")) {
    levelButtons.replaceChildren();
    for (const item of planLevels) {
      const button = element("button", item.name);
      button.type = "button";
      button.dataset.key = item.key;
      button.setAttribute("aria-label", levelLabel(item));
      button.addEventListener("click", () => { state.planKey = item.key; render(); });
      levelButtons.append(button);
    }
  }
  for (const button of levelButtons.children) button.setAttribute("aria-pressed", String(Number(button.dataset.key) === level?.key));
  $("#pilot-view-label").textContent = state.mode === "3d" ? "3D IFC MODEL" : "2D PLAN · " + (level?.name ?? "LEVEL");
  $("#pilot-tip").textContent = state.mode === "3d" ? "Drag to orbit · Click to select a candidate" : "Drag to pan · Click to select a candidate";
  $("#map-axis").hidden = state.mode !== "2d";
  const elevations = state.pair ? [state.pair.lower.elevation, state.pair.upper.elevation] : null;
  state.viewer.update({ mode:state.mode,plan,candidates:items,elevations,selected:state.selection,reset,focus:state.focused });
  state.viewer.setLayers(layers);
}

function setSelection(id) {
  state.selection = id;
  render();
}

for (const key of ["#choose-file","#change-file"]) $(key).addEventListener("click", () => input.click());
input.addEventListener("change", () => {
  if (input.files[0]) process(input.files[0]);
  input.value = "";
});
importCard.addEventListener("dragover", event => {
  event.preventDefault();
  importCard.classList.add("dragging");
});
importCard.addEventListener("dragleave", () => importCard.classList.remove("dragging"));
importCard.addEventListener("drop", event => {
  event.preventDefault();
  if (event.dataTransfer.files[0]) process(event.dataTransfer.files[0]);
});

for(const [id,scope] of [["#design-scope","design"],["#review-scope","review"],["#local-scope","local"]]){
  $(id).addEventListener("click",()=>{
    if(state.scope===scope)return;
    state.scope=scope;
    render(true);
  });
}
$("#design-roof").addEventListener("change",event=>{
  chooseRoof(state.design.roofs.find(roof=>String(roof.key)===event.target.value));
  render(true);
});
$("#design-base").addEventListener("change",event=>{
  chooseBase(state.levels.find(level=>String(level.key)===event.target.value));
  render(true);
});
$("#design-goal").addEventListener("change",event=>{
  // Keep the current proposal selected so preference conflicts remain visible.
  render();
});
$("#design-focus").addEventListener("click",()=>{state.designFocus=!state.designFocus;render(true);});
$("#pair").addEventListener("change", event => applyPair(event.target.value));
$("#candidate-select").addEventListener("change", event => setSelection(event.target.value));
for (const [control, mode] of [["#view-3d","3d"],["#view-2d","2d"]]) {
  $(control).addEventListener("click", () => {
    if(state.scope==="design")state.designMode=mode;
    else state.mode=mode;
    render();
  });
}
for (const control of ["#show-arch","#show-existing","#show-columns","#show-walls","#show-beams","#show-slabs"]) {
  $(control).addEventListener("change", () => render());
}
const opacity = $("#pilot-opacity");
opacity.addEventListener("input", () => {
  $("#pilot-opacity-value").value = opacity.value + "%";
  opacity.style.setProperty("--range", (Number(opacity.value)-10)/0.9 + "%");
  state.viewer.setLayers(settings());
});
$("#focus-scheme").addEventListener("click", () => { state.focused=!state.focused; render(true); });
$("#pilot-reset").addEventListener("click", () => state.viewer.fit());
$("#pilot-in").addEventListener("click", () => state.viewer.zoom(1.20));
$("#pilot-out").addEventListener("click", () => state.viewer.zoom(1/1.20));
$("#pilot-stage").addEventListener("keydown", event => {
  if (event.target.id !== "ifc-canvas") return;
  if (!["+","-","0","="].includes(event.key)) return;
  event.preventDefault();
  if (event.key === "0") state.viewer.fit();
  else state.viewer.zoom(event.key === "-" ? 1/1.20 : 1.20);
});
$("#show-method").addEventListener("click", () => $("#pilot-method").showModal());
$("#close-method").addEventListener("click", () => $("#pilot-method").close());

async function openDefaultProject() {
  state.loading = true;
  const status = $("#import-status");
  status.textContent = "Loading Demo pavilion geometry.";
  try {
    const model = await loadProject();
    accept("Demo pavilion",model,true);
  } catch {
    $("#import-title").textContent = "Open an IFC model";
    $("#import-help").textContent = "Choose an .ifc file or drag it here. The file is processed in your browser.";
    $("#source-label").textContent = "Processed locally in your browser";
    status.textContent = "Could not open the Demo pavilion preview. Reload the page or select your IFC file.";
    importCard.hidden = false;
  } finally {
    state.loading = false;
    $("#choose-file").disabled = false;
  }
}
document.querySelector(".proposalHead a").addEventListener("click",()=>{$("#agents").open=true});
openDefaultProject();

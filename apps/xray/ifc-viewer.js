import * as three from "./vendor/three.module.min.js";
import { OrbitControls } from "./vendor/OrbitControls.js";
import { conceptColor } from "./ifc-design.js?v=11";
import { isExisting, isWall, systemBounds } from "./ifc-pilot.js?v=6";

const colors = { beam:"#ffd071", slab:"#ac97f0", column: "#ffac72", wall: "#65d7c7", existing: "#86a7e4", walls: "#a1bbca", floors: "#687f95", facade: "#78939d" };
const v3 = (...values) => new three.Vector3(...values);

function geometryFrom(positions) {
  const geometry = new three.BufferGeometry();
  geometry.setAttribute("position", new three.BufferAttribute(positions instanceof Float32Array ? positions : Float32Array.from(positions), 3));
  return geometry;
}

function joinPoints(elements) {
  const out = new Float32Array(elements.reduce((n, element) => n + element.points.length, 0));
  let offset = 0;
  for (const { points } of elements) {
    out.set(points, offset);
    offset += points.length;
  }
  return out;
}

function disposeChildren(group) {
  const materials = new Set();
  group.traverse(node => {
    if (node.geometry) node.geometry.dispose();
    if (node.material) materials.add(node.material);
  });
  materials.forEach(material => material.dispose());
  group.clear();
}

export function createIfcViewer(canvas, stage, onPick) {
  const renderer = new three.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  const scene = new three.Scene();
  scene.add(new three.HemisphereLight(0xe1f2fb, 0x48545c, 2.1));
  const light = new three.DirectionalLight(0xffe2c6, 1.7);
  light.position.set(40,75,15);
  scene.add(light);

  const arch = new three.Group(), structural = new three.Group(), planArch = new three.Group(), planExisting = new three.Group();
  const markers = new three.Group(), reviewPoints = new three.Group();
  scene.add(arch, structural, planArch, planExisting, markers, reviewPoints);
  const grids = new three.Group();
  scene.add(grids);
  const camera = new three.OrthographicCamera(-100, 100, 100, -100, 0.1, 2000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = false;
  controls.minZoom = 0.40;
  controls.maxZoom = 7;
  controls.maxPolarAngle = Math.PI / 2 + 0.20;
  controls.addEventListener("change", draw);
  let modelBox;
  let planBox;
  let focusBox;
  let activeMode = "3d";
  let composed;
  let viewHeight = 60;
  let show = { arch: true, existing: true, column: true, wall: true, opacity: 0.34 };
  let fitted = false;

  function draw() {
    if (fitted) renderer.render(scene, camera);
  }
  function frustum() {
    const width = Math.max(stage.clientWidth, 10), height = Math.max(stage.clientHeight, 10);
    const half = viewHeight / 2;
    camera.top = half;
    camera.bottom = -half;
    camera.left = -half * width / height;
    camera.right = -camera.left;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    draw();
  }
  const ro = new ResizeObserver(frustum);
  ro.observe(stage);

  function fit() {
    const box = focusBox ?? (activeMode === "3d" ? modelBox : planBox);
    if (!box || box.isEmpty()) return;
    const center = box.getCenter(v3()), span = box.getSize(v3());
    const width = Math.max(stage.clientWidth, 10), height = Math.max(stage.clientHeight, 10);
    const longEdge = Math.max(6, span.x, span.y, span.z);
    const depth = Math.max(30, longEdge * 1.8);
    viewHeight = activeMode === "2d"
      ? Math.max(span.z, span.x * height / width) * 1.24
      : Math.max((span.x + span.z) * 0.55 * height / width, (span.x + span.z) * 0.27 + span.y * 0.78) * 1.26;
    viewHeight = Math.max(6, viewHeight);
    camera.zoom = 1;
    camera.near = 0.08;
    camera.far = depth * 6;
    if (activeMode === "2d") {
      camera.up.set(0, 0, -1);
      camera.position.copy(center.clone().add(v3(0, depth, 0.0001)));
    } else {
      camera.up.set(0, 1, 0);
      camera.position.copy(center.clone().add(v3(depth * 0.68, depth * 0.55, depth * 0.82)));
    }
    controls.target.copy(center);
    // OrbitControls stores the up-axis when constructed. A fixed top view uses our pan handlers instead.
    controls.enabled = activeMode === "3d";
    camera.lookAt(center);
    if (controls.enabled) controls.update();
    fitted = true;
    frustum();
  }

  function load(model) {
    for (const group of [arch, structural, planArch, planExisting, markers, grids, reviewPoints]) disposeChildren(group);
    const groups = { walls: [], floors: [], facade: [], existing: [] };
    for (const element of model.elements) {
      if (!element.visible) continue;
      let category = "facade";
      if (isExisting(element.type)) category = "existing";
      else if (isWall(element.type)) category = "walls";
      else if (element.type === "IFCSLAB" || element.type === "IFCROOF") category = "floors";
      groups[category].push(element);
    }
    for (const [category, elements] of Object.entries(groups)) {
      if (!elements.length) continue;
      const geometry = geometryFrom(joinPoints(elements));
      geometry.computeVertexNormals();
      const material = new three.MeshLambertMaterial({ color: colors[category], side: three.DoubleSide, transparent: true, opacity: .34, depthWrite: false });
      const mesh = new three.Mesh(geometry, material);
      mesh.userData.category = category;
      if (category === "existing") {
        mesh.renderOrder = 2;
        structural.add(mesh);
      } else {
        mesh.renderOrder = category === "floors" ? 0 : 1;
        arch.add(mesh);
      }
    }
    const b = model.bounds;
    modelBox = new three.Box3(v3(b[0],b[1],b[2]), v3(b[3],b[4],b[5]));
    const edge = Math.max(b[3] - b[0], b[5] - b[2]);
    const size = Math.ceil(edge / 10) * 10 + 12;
    const grid = new three.GridHelper(size, Math.max(8, Math.min(30, Math.round(size / 5))), "#354750", "#27343b");
    grid.position.y = b[1] - 0.05;
    grid.material.transparent = true;
    grid.material.opacity = 0.70;
    grids.add(grid);
    setLayers(show);
  }

  function renderPlan(plan) {
    disposeChildren(planArch);
    disposeChildren(planExisting);
    if (!plan) { planBox = modelBox; return; }
    const floor = plan.slabs.flatMap(({ a, b, c }) => [a[0],0,a[1],b[0],0,b[1],c[0],0,c[1]]);
    if (floor.length) {
      const fill = new three.Mesh(geometryFrom(floor), new three.MeshBasicMaterial({ color:"#2a404c",side:three.DoubleSide,transparent:true,opacity:0.62,depthWrite:false }));
      fill.userData.kind = "fill";
      planArch.add(fill);
    }
    const addLines = (segments, color, root, y) => {
      if (!segments.length) return;
      const coords = segments.flatMap(([a,b]) => [a[0],y,a[1],b[0],y,b[1]]);
      const lines = new three.LineSegments(geometryFrom(coords), new three.LineBasicMaterial({ color,transparent:true,opacity:0.8 }));
      root.add(lines);
    };
    addLines(plan.outlines, "#b3c5cf", planArch, 0.08);
    addLines(plan.existing, "#9cb9ef", planExisting, 0.1);
    planBox = new three.Box3().setFromObject(planArch);
    if (planBox.isEmpty()) planBox = modelBox;
  }

  function buildMarkers(items, elevations, selected) {
    disposeChildren(markers);
    const isPlan = activeMode === "2d";
    const length = elevations ? elevations[1]-elevations[0] : 0;
    for (const candidate of items) {
      const { id, kind, a, b, c } = candidate;
      const chosen = selected === id;
      const color = chosen ? "#fff1d0" : colors[kind];
      const upper = isPlan ? .30 : elevations[1];
      const y = isPlan ? .30 : elevations[0] + length/2;
      const material = new three.MeshBasicMaterial({
        color, side:three.DoubleSide, transparent:true,
        opacity:kind === "slab" ? chosen ? .60 : .29 : chosen ? .95 : .85,
        depthTest:false,depthWrite:false,
      });
      const height = isPlan ? .13 : length;
      const wide = isPlan ? .85 : .54;
      let geometry;
      if (kind === "slab") {
        geometry = geometryFrom([a,b,c].flatMap(point => [point[0],upper-.03,point[1]]));
      } else if (kind === "column") {
        geometry = new three.BoxGeometry(wide,height,wide);
      } else {
        geometry = new three.BoxGeometry(candidate.length,kind === "beam" ? .16 : height,kind === "beam" ? .23 : .40);
      }
      const spotted = new three.Mesh(geometry,material);
      if (kind === "column") {
        spotted.position.set(a[0],y,a[1]);
      } else if (kind !== "slab") {
        spotted.rotation.y = -Math.atan2(b[1]-a[1],b[0]-a[0]);
        spotted.position.set((a[0]+b[0])/2,kind === "beam" ? upper : y,(a[1]+b[1])/2);
      }
      spotted.userData = { id, kind };
      spotted.renderOrder = kind === "slab" ? 3 : chosen ? 6 : kind === "beam" ? 5 : 4;
      markers.add(spotted);
    }
  }

  function setLayers(settings) {
    show = settings;
    arch.visible = activeMode === "3d" && settings.arch;
    structural.visible = activeMode === "3d" && settings.existing;
    planArch.visible = activeMode === "2d" && settings.arch;
    planExisting.visible = activeMode === "2d" && settings.existing;
    grids.visible = activeMode === "3d";
    for (const mesh of arch.children) {
      const category = mesh.userData.category;
      const factor = category === "facade" ? 0.78 : 1;
      mesh.material.opacity = settings.opacity * factor;
      mesh.material.depthWrite = settings.opacity > 0.95;
    }
    for (const mesh of structural.children) mesh.material.opacity = 0.75;
    for (const node of planArch.children) node.material.opacity = node.userData.kind === "fill" ?
      0.21 + settings.opacity * 0.53 : 0.34 + settings.opacity * 0.56;
    for (const mesh of markers.children) mesh.visible = settings[mesh.userData.kind];
    draw();
  }

  function renderReview(review) {
    disposeChildren(reviewPoints);
    for (const group of review ?? []) {
      for (const path of group.active ? group.traces : []) {
        if(path.length<2)continue;
        const line=new three.Line(geometryFrom(path.flat()),
          new three.LineBasicMaterial({color:"#81d9ec",depthTest:false,transparent:true,opacity:.9}));
        line.renderOrder=7;
        reviewPoints.add(line);
      }
      const measurements=[{ ...group,crest:true },...(group.active ? group.feet : [])];
      for (const node of measurements) {
        const marker=new three.Mesh(new three.SphereGeometry(node.crest?.56:.25,12,8),
          new three.MeshBasicMaterial({color:node.crest ? (group.active?"#b4f1fb":"#53a7bd") : "#ffe4aa",depthTest:false,transparent:true,opacity:.95}));
        marker.position.set(node.x,node.y,node.z);
        marker.renderOrder=8;
        reviewPoints.add(marker);
      }
    }
  }

  function renderConcept(concept,isPlan) {
    if(!concept)return;
    const project=([x,y,z])=>isPlan?[x,.22,z]:[x,y,z];
    function drawLine(points,color){
      const geom=geometryFrom(points.flat());
      const mat=new three.LineBasicMaterial({color,depthTest:false,transparent:true,opacity:.95});
      const line=new three.Line(geom,mat);
      line.renderOrder=9;
      reviewPoints.add(line);
    }
    for(const source of concept.lines){
      if(isPlan && source.type==="brace")continue;
      drawLine(source.points.map(project),conceptColor[source.type]);
    }
    for(const support of concept.supports){
      const [x,y,z]=project(support.foot);
      if(!isPlan){
        drawLine([support.top,support.foot],conceptColor.support);
        const cone=new three.Mesh(new three.ConeGeometry(.14,.31,9),
          new three.MeshBasicMaterial({color:conceptColor.support,depthTest:false}));
        cone.rotation.z=Math.PI;
        cone.position.set(x,y+(support.top[1]-y)*.20,z);
        cone.renderOrder=10;
        reviewPoints.add(cone);
      }
      const mark=new three.Mesh(
        support.inPlan?new three.SphereGeometry(.17,10,8):new three.RingGeometry(.19,.28,18),
        new three.MeshBasicMaterial({color:conceptColor.support,depthTest:false,side:three.DoubleSide}));
      if(!support.inPlan)mark.rotation.x=-Math.PI/2;
      mark.position.set(x,y,z);
      mark.renderOrder=10;
      reviewPoints.add(mark);
    }
  }

  function update({ mode, plan, candidates, elevations, selected, reset, focus, review, concept, conceptFocus }) {
    const planChanged = composed?.plan !== plan;
    const modeChanged = activeMode !== mode;
    activeMode = mode;
    if (mode === "2d" && (planChanged || modeChanged)) renderPlan(plan);
    const b = concept && conceptFocus ? concept.bounds : focus ? systemBounds(candidates,elevations) : null;
    focusBox = b ? new three.Box3(v3(b[0],mode === "2d" ? 0 : b[1],b[2]),v3(b[3],mode === "2d" ? .3 : b[4],b[5])) : null;
    buildMarkers(candidates, elevations, selected);
    renderReview(review);
    renderConcept(concept,mode==="2d");
    setLayers(show);
    if (reset || modeChanged || (mode === "2d" && planChanged) || composed?.focus !== focus || composed?.conceptFocus !== conceptFocus) fit();
    composed = { plan, focus, conceptFocus };
  }

  const ray = new three.Raycaster();
  let start;
  canvas.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    start = { x:event.clientX,y:event.clientY,px:event.clientX,py:event.clientY,id:event.pointerId };
    if (activeMode === "2d") canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", event => {
    if (!start || start.id !== event.pointerId || activeMode !== "2d") return;
    const pan = viewHeight / (stage.clientHeight * camera.zoom);
    camera.position.x -= (event.clientX - start.px) * pan;
    camera.position.z -= (event.clientY - start.py) * pan;
    start.px = event.clientX;
    start.py = event.clientY;
    draw();
  });
  canvas.addEventListener("pointerup", event => {
    if (!start || start.id !== event.pointerId) return;
    const still = Math.hypot(event.clientX-start.x,event.clientY-start.y) <= 5;
    start = null;
    if (!still) return;
    const rect = canvas.getBoundingClientRect();
    const coord = new three.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(coord,camera);
    const hits = ray.intersectObjects(markers.children.filter(mesh => mesh.visible),false);
    const hit = hits.find(item=>item.object.userData.kind !== "slab") ?? hits[0];
    if (hit) onPick(hit.object.userData.id);
  });
  canvas.addEventListener("pointercancel", () => { start = null; });
  function zoom(factor) {
    camera.zoom = Math.max(0.40, Math.min(7, camera.zoom * factor));
    camera.updateProjectionMatrix();
    draw();
  }

  return { load, update, fit, zoom, setLayers };
}

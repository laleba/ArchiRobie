import { conceptColor } from "./ifc-design.js?v=11";
import { isExisting, isWall, systemBounds } from "./ifc-pilot.js?v=6";

const palette = { column:"#ffac72", wall:"#65d7c7", existing:"#92aff0", wallSurface:"#a6bdca", floor:"#819bb4", facade:"#8aa9b2", beam:"#ffd071", slab:"#ac97f0" };
const priority = { slab:0, wall:1, beam:2, column:3 };
const defaultCamera = { a:-0.65, e:0.54, zoom:1, x:0, y:0 };
const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const alpha = (color, amount) => color + Math.round(clamp(amount,0,1)*255).toString(16).padStart(2,"0");

function planLimits(plan, model) {
  if (!plan) return [model.bounds[0],model.bounds[2],model.bounds[3],model.bounds[5]];
  const bounds = [Infinity,Infinity,-Infinity,-Infinity];
  const expand = ([x,z]) => {
    bounds[0] = Math.min(bounds[0],x);
    bounds[1] = Math.min(bounds[1],z);
    bounds[2] = Math.max(bounds[2],x);
    bounds[3] = Math.max(bounds[3],z);
  };
  plan.slabs.forEach(({a,b,c}) => { expand(a);expand(b);expand(c); });
  plan.outlines.forEach(([a,b]) => { expand(a);expand(b); });
  return Number.isFinite(bounds[0]) ? bounds : [model.bounds[0],model.bounds[2],model.bounds[3],model.bounds[5]];
}

function prepareTriangles(model) {
  const triangles = [];
  const facade = [];
  const solid = model.elements.filter(element => element.visible && !["IFCPLATE","IFCMEMBER","IFCRAILING"].includes(element.type));
  for (const element of solid) {
    const v = element.points;
    const step = Math.max(1,Math.ceil(v.length / 9 / 750));
    const category = isExisting(element.type) ? "existing" : isWall(element.type) ? "wallSurface" :
      (element.type === "IFCSLAB" || element.type === "IFCROOF") ? "floor" : "facade";
    for (let i = 0; i < v.length; i += 9 * step) {
      const a = [v[i],v[i+1],v[i+2]], b = [v[i+3],v[i+4],v[i+5]], c = [v[i+6],v[i+7],v[i+8]];
      const n = (b[2]-a[2])*(c[0]-a[0]) - (b[0]-a[0])*(c[2]-a[2]);
      const horizontal = Math.abs(n) > 0.00001 && Math.max(a[1],b[1],c[1]) - Math.min(a[1],b[1],c[1]) < 0.06;
      triangles.push({ points:[a,b,c], category, light:horizontal ? 1 : 0.64 });
    }
  }
  for (const element of model.elements) {
    if (!["IFCPLATE","IFCMEMBER"].includes(element.type)) continue;
    const b = element.bounds;
    const spans = [b[3]-b[0],b[4]-b[1],b[5]-b[2]];
    let axis = 0;
    for (let i=1;i<3;i++) if (spans[i] > spans[axis]) axis = i;
    const first = b.slice(0,3).map((r,i) => (r + b[3+i])/2);
    const second = first.slice();
    first[axis] = b[axis];
    second[axis] = b[axis+3];
    if (spans[axis]>0.08) facade.push([first,second]);
  }
  return { triangles, facade };
}

function distanceToLine([x,y], [[a,b],[c,d]]) {
  const dx=c-a,dy=d-b;
  const t=clamp(((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1),0,1);
  return Math.hypot(x-a-t*dx,y-b-t*dy);
}

export function createCanvasIfcViewer(canvas, stage, onPick) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("The browser could not initialize the 2D drawing.");
  let model, source, view, bounds2D, focusBounds;
  let options = { arch:true, existing:true, column:true, wall:true, opacity:0.34 };
  let camera = { ...defaultCamera };
  let pending = false;
  let hitZones = [];
  const resize = new ResizeObserver(queue);
  resize.observe(stage);

  function queue() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(paint);
  }

  function path(points, close = false) {
    ctx.moveTo(...points[0]);
    for (const pos of points.slice(1)) ctx.lineTo(...pos);
    if (close) ctx.closePath();
  }

  function line(points, color, width = 1) {
    ctx.beginPath();
    path(points);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function text(value,x,y) {
    ctx.font = "11px monospace";
    ctx.textBaseline = "bottom";
    const width = ctx.measureText(value).width;
    ctx.fillStyle = "#2a261f";
    ctx.strokeStyle = "#9a7053";
    ctx.beginPath();
    ctx.roundRect(x-5,y-16,width+10,19,4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fff0d0";
    ctx.fillText(value,x,y);
  }

  function areaMarker(id, points, color, selected) {
    ctx.beginPath();
    path(points,true);
    ctx.fillStyle=alpha(color,selected?0.55:0.24);
    ctx.fill();
    ctx.lineWidth=selected?2:1;
    ctx.strokeStyle=alpha(color,selected?.96:.54);
    ctx.stroke();
    hitZones.push({ id,path:[points[0],points[1]],quad:points,area:true });
    return [id,(points[0][0]+points[1][0]+points[2][0])/3+7,(points[0][1]+points[1][1]+points[2][1])/3-8];
  }

  function drawConcept(project, plan) {
    const concept=view.concept;
    if(!concept)return;
    for(const part of concept.lines){
      if(plan && part.type==="brace")continue;
      line(part.points.map(project),conceptColor[part.type],part.type==="roof"?2.7:1);
    }
    for(const support of concept.supports){
      const top=project(support.top), ground=project(support.foot);
      if(!plan){
        const tip=[top[0]+(ground[0]-top[0])*.78,top[1]+(ground[1]-top[1])*.78];
        line([top,ground],conceptColor.support,2.5);
        const angle=Math.atan2(ground[1]-top[1],ground[0]-top[0]);
        const wing=t=>[tip[0]-Math.cos(t)*7,tip[1]-Math.sin(t)*7];
        line([wing(angle-.6),tip,wing(angle+.6)],conceptColor.support,1.5);
      }
      ctx.beginPath();
      ctx.arc(...ground,support.inPlan?4.1:5.6,0,Math.PI*2);
      ctx.strokeStyle=conceptColor.support;
      ctx.lineWidth=1.7;
      if(support.inPlan){ctx.fillStyle=conceptColor.support;ctx.fill();}
      ctx.stroke();
    }
  }

  function drawPlan(width,height) {
    if (!view.plan) return;
    const [x0,z0,x1,z1] = bounds2D;
    const factor = Math.min((width-48)/Math.max(2,x1-x0),(height-70)/Math.max(2,z1-z0))*camera.zoom;
    const p = ([x,z]) => [width/2+camera.x+(x-(x0+x1)/2)*factor,height/2+camera.y+(z-(z0+z1)/2)*factor];
    function stroke(segments,color,width) {
      ctx.beginPath();
      for (const segment of segments) path(segment.map(p));
      ctx.strokeStyle=color;
      ctx.lineWidth=width;
      ctx.stroke();
    }
    if (options.arch) {
      ctx.beginPath();
      for (const {a,b,c} of view.plan.slabs) path([p(a),p(b),p(c)],true);
      ctx.fillStyle = alpha("#638499",0.20+options.opacity*0.25);
      ctx.fill();
      stroke(view.plan.outlines,alpha("#c2d5de",0.42+options.opacity*.49),0.85);
    }
    if (options.existing) stroke(view.plan.existing,palette.existing,1.4);
    let annotation;
    for (const candidate of view.candidates) {
      const {a,b,c,id,kind} = candidate;
      if (!options[kind]) continue;
      const selected = view.selected === id;
      const color = selected ? "#ffecd1" : palette[kind];
      const start = p(a);
      if (kind === "slab") {
        const label = areaMarker(id,[start,p(b),p(c)],color,selected);
        if (selected) annotation = label;
      } else if (kind === "wall" || kind === "beam") {
        const end=p(b);
        line([start,end],color,selected ? 5 : kind === "beam" ? 2.2 : 3.5);
        hitZones.push({ id,path:[start,end] });
        if (selected) annotation = [id,(start[0]+end[0])/2+10,(start[1]+end[1])/2-8];
      } else {
        ctx.beginPath();
        ctx.arc(...start,selected ? 6.5 : 4.8,0,Math.PI*2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle="#2a2017";
        ctx.lineWidth=1;
        ctx.stroke();
        hitZones.push({ id,path:[start,start] });
        if (selected) annotation = [id,start[0]+10,start[1]-8];
      }
    }
    if (annotation) text(...annotation);
    drawConcept(([x,,z])=>p([x,z]),true);
    const meters = factor > 11 ? 2 : factor > 5.2 ? 5 : 10;
    const scale = meters * factor, x=width-25-scale,y=height-39;
    line([[x,y-4],[x,y],[x+scale,y],[x+scale,y-4]],"#9db9c5");
    ctx.fillStyle="#afc9d4";
    ctx.textBaseline="bottom";
    ctx.font="10px monospace";
    ctx.fillText(meters+" m",x,y-6);
  }

  function drawModel(width,height) {
    const [x0,y0,z0,x1,y1,z1] = focusBounds ?? model.bounds;
    const center=[(x0+x1)/2,(y0+y1)/2,(z0+z1)/2];
    const sa=Math.sin(camera.a),ca=Math.cos(camera.a),se=Math.sin(camera.e),ce=Math.cos(camera.e);
    function local([x,y,z]) {
      const dx=x-center[0],dy=y-center[1],dz=z-center[2], across=sa*dx+ca*dz;
      return [ca*dx-sa*dz,se*across-ce*dy,ce*across+se*dy];
    }
    const corners = [x0,x1].flatMap(x=>[y0,y1].flatMap(y=>[z0,z1].map(z=>local([x,y,z]))));
    const extent = k => Math.max(...corners.map(p=>p[k]))-Math.min(...corners.map(p=>p[k]));
    const scale = Math.min((width-65)/Math.max(4,extent(0)),(height-65)/Math.max(4,extent(1)))*camera.zoom;
    function p(pos) {
      const [u,v,depth]=local(pos);
      return [width/2+camera.x+u*scale,height/2+camera.y+v*scale,depth];
    }
    const screen = pos => p(pos).slice(0,2);
    const pad=3;
    const groundX0=Math.floor((x0-pad)/5)*5, groundX1=Math.ceil((x1+pad)/5)*5;
    const groundZ0=Math.floor((z0-pad)/5)*5, groundZ1=Math.ceil((z1+pad)/5)*5;
    const base=y0-0.01;
    for (let x=groundX0;x<=groundX1;x+=Math.max(5,Math.ceil((groundX1-groundX0)/150)*5)) {
      line([screen([x,base,groundZ0]),screen([x,base,groundZ1])],"#33444b");
    }
    for (let z=groundZ0;z<=groundZ1;z+=Math.max(5,Math.ceil((groundZ1-groundZ0)/150)*5)) {
      line([screen([groundX0,base,z]),screen([groundX1,base,z])],"#33444b");
    }

    const ordered = [];
    for (const tri of source.triangles) {
      if (tri.category === "existing" ? !options.existing : !options.arch) continue;
      const pts=tri.points.map(p);
      if (pts.every(a=>a[0]<-1) || pts.every(a=>a[0]>width+1) ||
          pts.every(a=>a[1]<-1) || pts.every(a=>a[1]>height+1)) continue;
      const screenArea=(pts[1][0]-pts[0][0])*(pts[2][1]-pts[0][1])-(pts[1][1]-pts[0][1])*(pts[2][0]-pts[0][0]);
      if(Math.abs(screenArea)<0.13) continue;
      ordered.push({ depth:(pts[0][2]+pts[1][2]+pts[2][2])/3,points:pts.map(pt=>pt.slice(0,2)), category:tri.category,light:tri.light });
    }
    ordered.sort((a,b)=>a.depth-b.depth);
    for (const {points,category,light} of ordered) {
      const strength = category === "existing" ? 0.80 : (0.06+options.opacity*0.66)*light;
      ctx.beginPath();
      path(points,true);
      ctx.fillStyle=alpha(palette[category],strength);
      ctx.fill();
      ctx.strokeStyle=alpha(palette[category],strength*0.15);
      ctx.lineWidth=0.55;
      ctx.stroke();
    }
    if(options.arch) {
      ctx.beginPath();
      for (const points of source.facade) path(points.map(screen));
      ctx.strokeStyle=alpha(palette.facade,options.opacity*0.35);
      ctx.lineWidth=0.8;
      ctx.stroke();
    }

    let annotation;
    for (const item of view.candidates) {
      const {a,b,c,kind,id}=item;
      if(!options[kind])continue;
      const [lower,upper]=view.elevations;
      const at=(position,y)=>screen([position[0],y,position[1]]);
      const selected=view.selected===id;
      const color=selected?"#ffecd1":palette[kind];
      if (kind==="slab") {
        const label=areaMarker(id,[a,b,c].map(position=>at(position,upper)),color,selected);
        if(selected)annotation=label;
      } else if (kind==="beam") {
        const ends=[at(a,upper),at(b,upper)];
        line(ends,color,selected ? 5 : 2.7);
        hitZones.push({ id,path:ends });
        if(selected)annotation=[id,(ends[0][0]+ends[1][0])/2+10,(ends[0][1]+ends[1][1])/2-8];
      } else if (kind==="column") {
        const ends=[at(a,lower),at(a,upper)];
        line(ends,color,selected ? 6 : 4);
        hitZones.push({ id,path:ends });
        if(selected)annotation=[id,ends[1][0]+10,ends[1][1]-8];
      } else {
        const corners=[at(a,lower),at(b,lower),at(b,upper),at(a,upper)];
        ctx.beginPath();
        path(corners,true);
        ctx.fillStyle=alpha(color,selected?0.72:0.56);
        ctx.fill();
        ctx.lineWidth=selected?2:1.3;
        ctx.strokeStyle=color;
        ctx.stroke();
        hitZones.push({ id,path:[[(corners[0][0]+corners[1][0])/2,(corners[0][1]+corners[1][1])/2],[(corners[2][0]+corners[3][0])/2,(corners[2][1]+corners[3][1])/2]],quad:corners });
        if(selected)annotation=[id,(corners[2][0]+corners[3][0])/2+10,(corners[2][1]+corners[3][1])/2-8];
      }
    }
    drawConcept(screen,false);
    for (const group of view.review ?? []) {
      if (group.active) {
        for (const trace of group.traces) {
          if(trace.length>1)line(trace.map(screen),"#81d9ec",2.2);
        }
        for (const node of group.feet) {
          const [x,y]=screen([node.x,node.y,node.z]);
          ctx.beginPath();
          ctx.arc(x,y,4,0,Math.PI*2);
          ctx.strokeStyle="#ffe4aa";
          ctx.lineWidth=1.4;
          ctx.stroke();
        }
      }
      const [x,y]=screen([group.x,group.y,group.z]);
      ctx.beginPath();
      ctx.arc(x,y,group.active?6:4.5,0,Math.PI*2);
      ctx.fillStyle=group.active?"#b4f1fb":"#53a7bd";
      ctx.fill();
      text(group.id,x+10,y-2);
    }
    if(annotation)text(...annotation);
  }

  function paint() {
    pending=false;
    if(!model||!view)return;
    const width=stage.clientWidth,height=stage.clientHeight;
    if(!width||!height)return;
    const ratio=Math.min(window.devicePixelRatio||1,1.75);
    const px=Math.round(width*ratio),py=Math.round(height*ratio);
    if(canvas.width!==px||canvas.height!==py){canvas.width=px;canvas.height=py;}
    ctx.setTransform(px/width,0,0,py/height,0,0);
    ctx.clearRect(0,0,width,height);
    ctx.lineCap="round";
    hitZones=[];
    if(view.mode==="2d")drawPlan(width,height);
    else drawModel(width,height);
  }

  function load(next) { model=next; source=prepareTriangles(model); }
  function fit() { camera={...defaultCamera}; queue(); }
  function zoom(factor) { camera.zoom=clamp(camera.zoom*factor,0.45,7);queue(); }
  function update(next) {
    focusBounds=next.concept && next.conceptFocus ? next.concept.bounds : next.focus ? systemBounds(next.candidates,next.elevations) : null;
    const [a,,b,c,,d]=focusBounds??model.bounds;
    bounds2D=focusBounds?[a,b,c,d]:planLimits(next.plan,model);
    if(next.reset||view?.mode!==next.mode||view?.plan!==next.plan||view?.focus!==next.focus||view?.conceptFocus!==next.conceptFocus)fit();
    view={...next,candidates:[...next.candidates].sort((a,b)=>priority[a.kind]-priority[b.kind])};
    queue();
  }
  function setLayers(next) { options=next;queue(); }
  let gesture;
  canvas.addEventListener("pointerdown",event=>{
    if(event.button!==0)return;
    canvas.setPointerCapture(event.pointerId);
    gesture={id:event.pointerId,x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,moved:false};
  });
  canvas.addEventListener("pointermove",event=>{
    if(!gesture||gesture.id!==event.pointerId)return;
    if(!gesture.moved&&Math.hypot(event.clientX-gesture.startX,event.clientY-gesture.startY)<=4)return;
    gesture.moved=true;
    const dx=event.clientX-gesture.x,dy=event.clientY-gesture.y;
    if(view.mode==="2d"||event.shiftKey){camera.x+=dx;camera.y+=dy;}
    else{camera.a+=dx*.009;camera.e=clamp(camera.e-dy*.008,0.15,1.39);}
    gesture.x=event.clientX;gesture.y=event.clientY;queue();
  });
  canvas.addEventListener("pointerup",event=>{
    if(!gesture||gesture.id!==event.pointerId)return;
    const moved=gesture.moved;gesture=null;
    if(moved)return;
    const rect=canvas.getBoundingClientRect(),at=[event.clientX-rect.left,event.clientY-rect.top];
    const close=hitZones.map(item=>{
      if(item.quad){
        ctx.beginPath();
        path(item.quad,true);
        if(ctx.isPointInPath(at[0]*canvas.width/rect.width,at[1]*canvas.height/rect.height))return { id:item.id,distance:item.area ? 8.5 : 0 };
      }
      return { id:item.id,distance:item.area ? Infinity : distanceToLine(at,item.path) };
    }).sort((a,b)=>a.distance-b.distance)[0];
    if(close&&close.distance<9)onPick(close.id);
  });
  canvas.addEventListener("lostpointercapture",()=>{gesture=null;});
  canvas.addEventListener("wheel",event=>{
    if(!event.ctrlKey)return;
    event.preventDefault();
    zoom(event.deltaY>0?1/1.12:1.12);
  },{passive:false});

  return { load, update, fit, zoom, setLayers };
}

export const designOptions = {
  perimeter: {
    name:"Perimeter-supported steel trusses",
    path:["Roof","Steel trusses","Perimeter supports"],
    effect:"No new central columns are proposed. Supports move to the perimeter; entrances and clear height below the trusses are reviewed together.",
    check:"Check deflection, truss depth and roof-plane lateral stability for the long span.",
  },
  radial: {
    name:"Centrally supported radial ribs",
    path:["Roof","Radial ribs","Central and perimeter supports"],
    effect:"A central support is proposed. Spans are divided between the centre and perimeter. The central support may affect circulation, views or layout.",
    check:"Check how the concentrated central reaction reaches the lower level, together with connections and lateral stability.",
  },
};
export const conceptColor = { roof:"#5de0e4", brace:"#459fa1", support:"#ffca7e", issue:"#ffd17c" };

const lerp=(a,b,t)=>a.map((value,i)=>value+(b[i]-value)*t);
const planDistance=(a,b)=>Math.hypot(b[0]-a[0],b[1]-a[1]);

export function designRoofs(model) {
  const usable=element=>element.visible && element.bounds[3]-element.bounds[0]>2 &&
    element.bounds[5]-element.bounds[2]>2 && element.points.length>0;
  const roofs=model.elements.filter(element=>element.type==="IFCROOF" && usable(element));
  const upperSlabs=model.elements.filter(element=>element.type==="IFCSLAB" && usable(element))
    .sort((a,b)=>b.bounds[4]-a.bounds[4]);
  return (roofs.length ? roofs : upperSlabs.slice(0,1))
    .sort((a,b)=>b.bounds[4]-a.bounds[4])
    .map((roof,i)=>({ ...roof, label:roof.type==="IFCROOF"?"Roof "+(i+1):"Upper slab candidate" }));
}

function roofSurface(roof) {
  const v=roof.points;
  const triangles=[];
  for(let i=0;i<v.length;i+=9){
    const [ax,ay,az,bx,by,bz,cx,cy,cz]=v.subarray(i,i+9);
    const ux=bx-ax,uz=bz-az,vx=cx-ax,vz=cz-az;
    const div=ux*vz-uz*vx;
    if(Math.abs(div)<1e-7)continue;
    triangles.push({ax,ay,az,ux,uz,vx,vz,dy:by-ay,ey:cy-ay,div,
      x0:Math.min(ax,bx,cx),x1:Math.max(ax,bx,cx),z0:Math.min(az,bz,cz),z1:Math.max(az,bz,cz)});
  }
  return ([x,z], ceiling=Infinity)=>{
    let y=-Infinity;
    for(const t of triangles){
      if(x<t.x0 || x>t.x1 || z<t.z0 || z>t.z1)continue;
      const dx=x-t.ax,dz=z-t.az;
      const a=(dx*t.vz-dz*t.vx)/t.div, b=(t.ux*dz-t.uz*dx)/t.div;
      if(a>=-1e-5 && b>=-1e-5 && a+b<=1.00001){const h=t.ay+a*t.dy+b*t.ey;if(h<ceiling)y=Math.max(y,h);}
    }
    return Number.isFinite(y)?y:null;
  };
}

function bestCenter(bounds, height) {
  const [x0,,z0,x1,,z1]=bounds;
  const width=x1-x0,depth=z1-z0;
  const near=Math.min(width,depth)*0.09;
  let best=null;
  let score=Infinity;
  for(let i=1;i<12;i++){
    for(let j=1;j<12;j++){
      const x=x0+width*i/12,z=z0+depth*j/12;
      if(height([x,z])===null)continue;
      if([[x+near,z],[x-near,z],[x,z+near],[x,z-near]].some(point=>height(point)===null))continue;
      const rank=Math.hypot(i-6,j-6);
      if(rank<score){best=[x,z];score=rank;}
    }
  }
  return best;
}

function stripRuns(height, alongX, across, min, max) {
  const point=value=>alongX?[value,across]:[across,value];
  const steps=Math.ceil((max-min)/0.31);
  const runs=[];
  let start=null;
  for(let i=0;i<=steps+1;i++){
    const p=point(min+(max-min)*i/steps);
    if(i<=steps && height(p)!==null){
      if(start===null)start=i;
    }else if(start!==null){
      const a=point(min+(max-min)*start/steps),b=point(min+(max-min)*(i-1)/steps);
      if(planDistance(a,b)>2.7)runs.push([a,b]);
      start=null;
    }
  }
  return runs.sort((a,b)=>planDistance(...b)-planDistance(...a));
}

function roofProfile(a,b,height,steps=12) {
  const points=[];
  for(let j=0;j<=steps;j++){
    const [x,z]=lerp(a,b,j/steps), y=height([x,z]);
    if(y===null)return null;
    points.push([x,y-0.24,z]);
  }
  return points;
}

function radialPaths(center,height,limit) {
  const rays=[];
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4;
    const u=[Math.cos(angle),Math.sin(angle)];
    let reach=0;
    for(let t=0.28;t<=limit;t+=0.28){
      if(height([center[0]+t*u[0],center[1]+t*u[1]])===null)break;
      reach=t;
    }
    if(reach<2.5)continue;
    const b=[center[0]+reach*.91*u[0],center[1]+reach*.91*u[1]];
    const p=roofProfile(center,b,height);
    if(p)rays.push(p);
  }
  return rays;
}

function spanningTrusses(roof,height,center) {
  const [x0,,z0,x1,,z1]=roof.bounds;
  const alongX=x1-x0<=z1-z0;
  const [min,max]=alongX?[x0,x1]:[z0,z1];
  const [near,far]=alongX?[z0,z1]:[x0,x1];
  const lines=[];
  for(const fraction of [.23,.41,.59,.77]){
    const across=near+(far-near)*fraction;
    const pair=stripRuns(height,alongX,across,min,max)[0];
    if(!pair)continue;
    const [a,b]=pair;
    const p=roofProfile(lerp(a,b,.06),lerp(a,b,.94),height,8);
    if(p)lines.push(p);
  }
  if(!lines.length && center){
    const pair=stripRuns(height,alongX,alongX?center[1]:center[0],min,max)[0];
    if(pair){
      const p=roofProfile(lerp(...pair,.06),lerp(...pair,.94),height,8);
      if(p)lines.push(p);
    }
  }
  return lines;
}

function floorContains([x,z], floors) {
  function side(a,b){return (b[0]-a[0])*(z-a[1])-(b[1]-a[1])*(x-a[0]);}
  return floors.some(({a,b,c})=>side(a,b)>=-.001&&side(b,c)>=-.001&&side(c,a)>=-.001);
}

export function designGeometry(roof, base, plan) {
  const height=roofSurface(roof);
  const center=bestCenter(roof.bounds,height);
  if(!center)return {};
  const [x0,,z0,x1,y1,z1]=roof.bounds;
  const roofs={
    perimeter:spanningTrusses(roof,height,center),
    radial:radialPaths(center,height,Math.hypot(x1-x0,z1-z0)),
  };
  const openings=plan.openings??[];
  const floors=plan.slabs??[];
  const crosses=[...openings];
  const result={};
  for(const [id,paths] of Object.entries(roofs)){
    if(paths.length<(id==="radial"?3:2))continue;
    const roofLines=paths.map(points=>({points,type:"roof"}));
    const braceLines=[];
    if(id==="perimeter"){
      for(const path of paths) {
        const lower=path.map(([x,y,z],i)=>[x,y-.64*Math.sin(Math.PI*i/(path.length-1)),z]);
        braceLines.push({points:lower,type:"brace"});
        for(let i=1;i<path.length;i++)braceLines.push({points:[path[i-1],lower[i]],type:"brace"});
      }
    }
    const footpoints=paths.flatMap(path=>id==="perimeter"?[path[0],path.at(-1)]:[path.at(-1)]);
    if(id==="radial")footpoints.push(paths[0][0]);
    const supports=footpoints.map(top=>{
      const [x,,z]=top;
      const foot=[x,base,z];
      const inPlan=floorContains([x,z],floors);
      const nearOpening=crosses.some(b=>x>=b[0]-.45 && x<=b[3]+.45 && z>=b[2]-.45 && z<=b[5]+.45);
      return {top,foot,inPlan,nearOpening};
    });
    const span=Math.max(...paths.map(path=>Math.hypot(path[0][0]-path.at(-1)[0],path[0][2]-path.at(-1)[2])));
    result[id]={
      id, span, interior:id==="radial"?1:0,
      lines:[...roofLines,...braceLines],
      supports, bounds:[x0-1.5,base-.6,z0-1.5,x1+1.5,y1+1,z1+1.5],
    };
  }
  explore(result,height,base,plan);
  for(const v of Object.values(result))Object.assign(v,{label:designOptions[v.id].name,check:designOptions[v.id].check});
  return result;
}


// Independent of storey assignments. A surface hit is not evidence of capacity.
export function traceSlabs(model,roof,concepts){
  const points=Object.values(concepts).flatMap(c=>c.supports);
  for(const slab of model.elements){
    if(slab.key===roof.key || slab.type!=='IFCSLAB' || !slab.visible)continue;
    const [xmin,ymin,zmin,xmax,,zmax]=slab.bounds;
    let sample;
    for(const p of points){
      const [x,y,z]=p.top;
      if(x<xmin||x>xmax||z<zmin||z>zmax||ymin>=y-.01)continue;
      sample??=roofSurface(slab);
      const h=sample([x,z],y-.01);
      if(h!==null&&(!p.hit||h>p.hit.h))p.hit={h,key:slab.key};
    }
  }
  for(const c of Object.values(concepts)){
    const hits=c.supports.filter(p=>p.hit);
    const heights=hits.map(p=>p.hit.h);
    const range=hits.length?' at '+Math.min(...heights).toFixed(2)+' to '+Math.max(...heights).toFixed(2)+' m':'';
    c.trace='3D slab scan · '+hits.length+'/'+c.supports.length+' vertical rays hit visible slabs'+range+'. '+hits.filter(p=>Math.abs(p.hit.h-p.foot[1])>.15).length+' hits differ from the selected level by over 0.15 m. Surface contacts only. Bearing unverified.';
  }
}

const families={
 space:["Space frame","Two-layer steel lattice","A deep lattice occupies the ceiling zone and keeps the middle open.","Check service routes through the lattice and connection depth."],
 diagrid:["Roof diagrid","Diagonal steel grid","A diagonal pattern changes the roof rhythm and edge junctions.","Check diagonal intersections, edge restraint and panel geometry."],
 shell:["Shell","Continuous shell study","Contour lines indicate a curved skin. Its springing edges reduce headroom.","Check curvature, edge thrust and openings before assuming shell action."],
 grid:["Gridshell","Curved rib network","Crossing curved ribs define a visible soffit with repeated joints.","Check bending radii, node angles and erection sequence."],
 hybrid:["Timber hybrid","Timber arches and steel ties","Exposed arches keep the centre open. Straight ties cross the room.","Check tie clearance, timber transport lengths and end connections."],
 concrete:["Concrete frame","Concrete beam grid","An interior column row divides the space into shorter bays.","Check circulation, column continuity and foundation alignment."]
}
for(const [id,[name,system,effect,check]] of Object.entries(families)){
  designOptions[id]={name,path:["Roof",system,id==="concrete"?"Column rows":"Edge supports"],effect,check}
}

// Wireframe studies only. Offsets describe the graphic profile, not member sizes.
function explore(result,height,base,plan){
  const source=result.perimeter
  if(!source)return
  const rows=source.lines.filter(l=>l.type==="roof").map(l=>l.points)
  if(rows.length<2)return
  const links=[]
  for(let i=1;i<rows.length;i++){
    for(let j=0;j<9;j++){
      const a=rows[i-1][j],b=rows[i][j]
      const n=Math.max(3,Math.ceil(planDistance(a,b)/.35))
      const path=roofProfile([a[0],a[2]],[b[0],b[2]],height,n)
      if(!path)return
      links.push({i,j,path})
    }
  }
  for(const id of Object.keys(families)){
    const lines=[],supports=[],lower=rows.map(()=>[])
    const line=(points,type="roof")=>lines.push({points,type})
    const drop=([x,y,z],d)=>[x,y-d,z]
    const curved=["grid","shell","hybrid"].includes(id)
    const profile=(p,j)=>drop(p,curved?Math.min(1.6,source.span*.06)*((j-4)/4)**2:0)
    const net=rows.map(row=>row.map(profile))
    const addSupport=top=>{
      const [x,,z]=top
      supports.push({top,foot:[x,base,z],inPlan:floorContains([x,z],plan.slabs??[]),
        nearOpening:(plan.openings??[]).some(b=>x>=b[0]-.45&&x<=b[3]+.45&&z>=b[2]-.45&&z<=b[5]+.45)})
    }
    for(const [i,row] of net.entries()){
      if(id!=="diagrid"||!i||i===net.length-1)line(row)
      addSupport(row[0]);addSupport(row[8])
      if(id==="concrete")addSupport(row[4])
      if(id==="hybrid")line([row[0],row[8]],"brace")
      if(id==="shell"&&i){
        for(let k=1;k<6;k++)line(row.map((p,j)=>lerp(net[i-1][j],p,k/6)))
      }
    }
    let valid=true
    for(const {i,j,path} of links){
      const a=net[i-1],b=net[i]
      if(id==="diagrid"&&j<8){
        for(const [p,q] of [[a[j],b[j+1]],[a[j+1],b[j]]]){
          if(!roofProfile([p[0],p[2]],[q[0],q[2]],height,Math.ceil(planDistance(p,q)/.35)))valid=false
          line([p,q])
        }
      }
      if(j===0||j===8||id==="space"||id==="grid"||id==="concrete"&&j===4)
        line(path.map(p=>profile(p,j)))
      if(id==="space"&&j<8){
        const corners=[a[j],a[j+1],b[j],b[j+1]]
        const low=drop(lerp(lerp(a[j],a[j+1],.5),lerp(b[j],b[j+1],.5),.5),.9)
        for(const p of corners)line([p,low],"brace")
        if(j)line([low,lower[i][j-1]],"brace")
        if(i>1)line([low,lower[i-1][j]],"brace")
        lower[i][j]=low
      }
    }
    if(!valid||supports.some(s=>s.top[1]<=base))continue
    const bays=net.flatMap(row=>[planDistance(row[0],row[4]),planDistance(row[4],row[8])])
    result[id]={id,lines,supports,interior:id==="concrete"?net.length:0,
      span:id==="concrete"?Math.max(...bays):source.span,bounds:source.bounds}
  }
}

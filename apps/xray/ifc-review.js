function endRegion(element, upper) {
  const { bounds, points } = element;
  const y = upper ? bounds[4] : bounds[1];
  const band = upper ? 0.035 : 0.07;
  let xMin = Infinity, xMax = -Infinity, zMin = Infinity, zMax = -Infinity;
  for (let i = 0; i < points.length; i += 3) {
    if (Math.abs(points[i + 1] - y) > band) continue;
    xMin = Math.min(xMin, points[i]);
    xMax = Math.max(xMax, points[i]);
    zMin = Math.min(zMin, points[i + 2]);
    zMax = Math.max(zMax, points[i + 2]);
  }
  return { key:element.key, x:(xMin+xMax)/2, y, z:(zMin+zMax)/2 };
}

function profileTrace(element) {
  const base=element.bounds[1], rise=element.bounds[4]-base;
  const sections=Array.from({length:23},()=>({x0:Infinity,x1:-Infinity,z0:Infinity,z1:-Infinity,y0:Infinity,y1:-Infinity}));
  for(let i=0;i<element.points.length;i+=3){
    const x=element.points[i], y=element.points[i+1], z=element.points[i+2];
    const section=sections[Math.min(sections.length-1,Math.max(0,Math.floor((y-base)/rise*sections.length)))];
    section.x0=Math.min(section.x0,x);
    section.x1=Math.max(section.x1,x);
    section.z0=Math.min(section.z0,z);
    section.z1=Math.max(section.z1,z);
    section.y0=Math.min(section.y0,y);
    section.y1=Math.max(section.y1,y);
  }
  return sections.filter(part=>Number.isFinite(part.x0))
    .map(part=>[(part.x0+part.x1)/2,(part.y0+part.y1)/2,(part.z0+part.z1)/2]);
}

export function reviewModel(model) {
  const base = model.bounds[1], top = model.bounds[4];
  const upperThreshold = base + (top-base)*0.54;
  const frames = model.elements.filter(element=>element.type==="IFCBEAM" && element.visible);
  const raised = frames.filter(({bounds})=>bounds[4]>upperThreshold && bounds[4]-bounds[1]>2.5);
  const marked = raised.map(element=>({ ...endRegion(element,true), foot:endRegion(element,false),trace:profileTrace(element) })).filter(({x,y,z})=>[x,y,z].every(Number.isFinite)).sort((a,b)=>a.y-b.y||a.key-b.key);
  const found = [];
  for (const item of marked) {
    const group = found.find(cluster=>cluster.every(other=>Math.hypot(item.x-other.x,item.z-other.z)<=2.0 && Math.abs(item.y-other.y)<=0.80));
    if (group) group.push(item);
    else found.push([item]);
  }
  const clusters = found.filter(cluster=>cluster.length>=3).map((cluster,i)=>{
    const mean = tag=>cluster.reduce((sum,item)=>sum+item[tag],0)/cluster.length;
    return { id:"Ü-"+(i+1), x:mean("x"),y:mean("y"),z:mean("z"),members:cluster.map(item=>item.key),feet:cluster.map(item=>item.foot),traces:cluster.map(item=>item.trace) };
  });
  return {
    frames:frames.length, raised:raised.length, clusters,
    columns:model.counts.IFCCOLUMN??0,
    grid:model.gridCount,
    analytical:model.analytical,
  };
}

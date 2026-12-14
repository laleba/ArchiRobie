// Synthetic input in the viewer's metres, Y up. No project file required.
export function loadProject(){
  const surface=(key,type,y)=>{
    const points=[]
    const vertex=(x,z)=>[x,y+(type==='IFCROOF'?1.5*(1-x*x/36):0),z]
    for(let x=-6;x<6;x++){
      const a=vertex(x,-9), b=vertex(x,9), c=vertex(x+1,9), d=vertex(x+1,-9)
      points.push(...a,...b,...c,...a,...c,...d)
    }
    return {key,type,visible:true,points:new Float32Array(points),
      bounds:[-6,y,-9,6,y+(type==='IFCROOF'?1.5:0),9]}
  }
  return {
    schema:'Synthetic', origin:[0,0,0], bounds:[-6,0,-9,6,7.5,9], gridCount:0,
    elements:[surface(1,'IFCSLAB',0),surface(2,'IFCROOF',6)],
    levels:[{key:3,name:'Ground',elevation:0}],
    analytical:{models:0,connections:0,footing:0},
    counts:{IFCWALL:0,IFCWALLSTANDARDCASE:0,IFCSLAB:1,IFCCOLUMN:0,IFCBEAM:0,IFCROOF:1}
  }
}

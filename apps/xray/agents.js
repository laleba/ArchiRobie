import {mount} from './review.js?v=14'
const n=x=>x.toLocaleString('en-GB',{maximumFractionDigits:2})
export function evaluate({options,id,goal,geometry}){
 const model=options[id]
 if(!model)return []
 const mass=!!model.massing
 const choices=Object.entries(options).filter(([,v])=>v).map(([key,v])=>({
 key,label:mass?(key==='inner'?'Interior row':'Perimeter'):v.label,
 count:v.columnsPerStory??v.supports.length,span:v.maxBeam??v.span,inside:v.interior,
 misses:v.supports?.filter(p=>!p.inPlan).length||0,near:v.supports?.filter(p=>p.nearOpening).length||0}))
 const cur=choices.find(x=>x.key===id)
 const critical=[]
 if(goal==='clear'&&cur.inside)critical.push('Interior supports conflict with the open-centre preference.')
 if(cur.misses)critical.push(cur.misses+' outside the floor footprint.')
 if(cur.near)critical.push(cur.near+' near openings.')
 if(model.supports?.some(p=>!p.hit||Math.abs(p.hit.h-p.foot[1])>.15))critical.push('Unresolved vertical slab contacts.')
 if(model.arcRise)critical.push('Maximum edge offset ≈ '+n(model.edgeGap)+' m.')
 return [
 ['Geometry',mass?n(model.width)+' × '+n(model.length)+' m · '+model.levels.length+' storeys · '+n(model.totalHeight)+' m tall · arc rise '+n(model.arcRise)+' m':geometry],
 ['Selected scheme',cur.label+' · '+cur.inside+' interior supports'],
 ['Design priority',goal==='clear'?'Keep the centre open':mass?'Compare shorter spans':'Central support possible'],
 ['Support count',choices.map(x=>x.label+' '+x.count).join(' · ')+(mass?' per floor':' candidates')],
 [mass?'Longest spans':'Plan runs',choices.map(x=>x.label+' '+n(x.span)+' m').join(' · ')+(mass?' · Selected transverse max '+n(model.maxTransverse)+' m':'')],
 ['Review flags',critical.join(' ')||'No flagged conflicts in these checks. Verify vertical continuity separately.',!!critical.length]
 ]
}
let refresh
export function updateAgents(input){
 const panel=document.getElementById('agents'),rows=evaluate(input)
 if(!refresh){
  panel.querySelector('p').textContent='Compare the six agents’ messages and recommendations with the measured geometry. Concept review only.'
  refresh=mount(panel)
 }
 panel.querySelector('summary span').textContent=rows.length?(rows.at(-1)[2]?'Review flags':'Geometry ready'):'Waiting for model'
 refresh(rows.length?{...Object.fromEntries(rows.map(([k,v])=>[k,v])),schemes:Object.entries(input.options).filter(([,v])=>v).map(([key,v])=>({
  selected:key===input.id,label:v.label??(key==='inner'?'interior row':'perimeter'),outside:v.supports?.filter(p=>!p.inPlan).length,check:key===input.id?v.check:undefined,
  span:n(v.maxBeam??v.span),inside:v.interior
 }))}:null)
 const grid=panel.querySelector('.agentGrid')
 grid.replaceChildren(...rows.map(([name,result,warn])=>{
  const box=document.createElement('div')
  box.classList.toggle('warn',!!warn)
  const title=document.createElement('small'),body=document.createElement('p')
  title.textContent=name;body.textContent=result;box.append(title,body);return box
 }))
}

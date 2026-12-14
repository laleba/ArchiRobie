export function mountFlow(ui,tasks){
 const names=[...tasks.map(t=>t[0]),'Architect']
 const points=[[360,40],[120,150],[360,150],[600,150],[360,260],[360,370],[360,475]]
 const routes={
 '01':'M266 40 Q120 40 120 114','02':'M360 71 V114','03':'M454 40 Q600 40 600 114',
 '12':'M214 150 H260','23':'M454 150 H500',
 '14':'M155 181 Q187 260 260 260','24':'M390 181 V224','34':'M565 181 Q533 260 460 260',
 '15':'M90 181 Q90 370 260 370','25':'M300 181 C205 211 205 304 300 334',
 '35':'M630 181 Q630 370 460 370','45':'M360 291 V334','56':'M360 401 V439'}
 const root=document.createElement('div')
 root.className='flowPanel'
 root.innerHTML='<div class="flowFrame"><svg viewBox="0 0 720 518" aria-label="Agent communication map"><defs></defs></svg></div><div class="flowDetail"><div class="flowKey"><span>Reviewing</span><span>Sent</span><span>Incoming</span></div><button type="button">Follow live</button><div class="flowText"></div></div>'
 ui.querySelector('output').after(root)
 const svg=root.querySelector('svg'),detail=root.querySelector('.flowText'),follow=root.querySelector('button')
 const make=(tag,attrs,parent=svg)=>{
  const el=document.createElementNS(svg.namespaceURI,tag)
  for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value)
  parent.append(el);return el
 }
 const colors=['#4e606b','#568c85','#64e8cb','#ffb273']
 colors.forEach((fill,i)=>make('path',{d:'M0 0 L7 3.5 L0 7 Z',fill},make('marker',{id:'route'+i,markerWidth:7,markerHeight:7,refX:6,refY:3.5,orient:'auto',markerUnits:'userSpaceOnUse'},svg.querySelector('defs'))))
 const edges=Object.entries(routes).map(([key,d])=>[+key[0],+key[1],make('path',{d,fill:'none'})])
 let selected=-1,active=-1,history=[],stopped=false
 const nodes=points.map(([x,y],i)=>{
  const g=make('g',{transform:'translate('+x+' '+y+')',role:'button',tabindex:0,'aria-label':names[i]})
  make('rect',{x:-94,y:-31,width:188,height:62,rx:12},g)
  make('text',{y:-6},g).textContent=names[i]
  const state=make('text',{y:15,class:'flowState'},g)
  g.onclick=()=>{selected=i;paint()}
  g.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();g.onclick()}}
  return [g,state]
 })
 function line(tag,s){const e=document.createElement(tag);e.textContent=s;detail.append(e)}
 function paint(){
  const last=history.length-1, focus=selected<0?last:selected
  edges.forEach(([a,b,path])=>{
   const sent=history[a]?.to.includes(names[b])
   const mode=!sent?0:a===focus?2:b===(selected<0?active:selected)?3:1
   path.setAttribute('stroke',colors[mode]);path.setAttribute('stroke-width',mode>1?3:1.5)
   path.setAttribute('marker-end','url(#route'+mode+')')
   path.classList.toggle('moving',mode>1&&active>=0&&selected<0)
  })
  nodes.forEach(([g,t],i)=>{
   const count=history.filter(m=>m.to.includes(names[i])).length
   t.textContent=i===6?(count?'Decision received':'Awaiting advice'):i===active?'Reviewing':history[i]?'Sent · '+history[i].to.length+' recipient'+(history[i].to.length===1?'':'s'):stopped?'Stopped':count?count+' received':'Waiting'
   g.setAttribute('class',i===active?'working':history[i]||i===6&&count?'done':count?'received':'')
   g.setAttribute('aria-pressed',String(i===selected))
  })
  follow.hidden=selected<0
  detail.replaceChildren()
  line('strong',selected>=0?names[selected]:active>=0?names[active]+' · reviewing':stopped?'Review stopped':last===5?'Review complete':'Live communication')
  if(selected<0&&active>=0)line('p','Reading from '+(tasks[active][1].map(j=>names[j]).join(', ')||'the project geometry'))
  if(selected>=0&&selected<6)line('p',tasks[selected][2])
  if(history[focus]){
   const item=history[focus]
   line('small',item.role+' → '+item.to.join(', '))
   line('p',item.message)
  }
  if(selected>=0)for(const item of history.filter(m=>m.to.includes(names[selected]))){line('small','From '+item.role);line('p',item.message)}
  if(selected<0&&last<0)line('p','Select a node to see its task. Run six agents to follow messages and decisions here.')
 }
 follow.onclick=()=>{selected=-1;paint()}
 paint()
 return {reset(){history=[];active=selected=-1;stopped=false;paint()},event(item){active=item.message?-1:names.indexOf(item.role);if(item.message)history.push(item);paint()},stop(){active=-1;stopped=true;paint()}}
}

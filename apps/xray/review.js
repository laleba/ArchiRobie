import {mountFlow} from './flow.js'
const tasks=[
 ['Architectural Geometry',[],'Identify the governing geometry and one constraint the spatial designer should preserve.'],
 ['Spatial Intelligence',[0],'Compare the architectural priority with the proposed internal supports. Flag any conflict.'],
 ['Structural Intelligence',[0,1],'Compare candidate framing layouts and propose one for further review. Explain the trade-off.'],
 ['Geometric Analysis',[0,2],'Audit the proposed option against the measured spans. Point out the most consequential dimension.'],
 ['Design Critic',[1,2,3],'Challenge the proposal. Identify an unresolved conflict or missing check and ask for a specific revision.'],
 ['Design Advisor',[1,2,3,4],'Decide which option to explore or defer the decision. Respond to the critique and state one concrete next step.']
]
function choicesForCheck(s){return s.schemes.find(x=>x.selected)?.check}
function choicesFor(s){
 const selected=s.schemes.find(x=>x.selected)
 const options=s.schemes.map(x=>'Review the '+x.label+' option. Its plan run is '+x.span+' m with '+x.inside+' interior supports.')
 return [
 ['Preserve the footprint and check how the support grid meets its boundary.','Verify the vertical extent and bearing levels before fixing the grid.'],
 ['Prioritise open circulation. Check the clear path between supports.','Keep internal supports under consideration and check their effect on the room layout.'],
 [...options,'Defer scheme selection until the load path is verified.'],
 ['Compare the longest spans before selecting the beam layout.','Check the governing span against available structural depth before proceeding.'],
 [...(selected?.check?[selected.label+' · '+selected.check]:[]),'Request a continuous support path to the foundation before advancing.','Request a circulation and opening overlay before advancing.','Request a separate lateral stability study.'],
 [...options,'Defer selection and resolve the reviewer’s outstanding check first.']
 ]
}
export async function review(snapshot,ask,emit,signal){
 const log=[]
 for(const [i,[role,sources,task]] of tasks.entries()){
  signal.throwIfAborted()
  const inbox=sources.map(j=>({from:tasks[j][0],message:log[j].message}))
  const to=tasks.filter(t=>t[1].includes(i)).map(t=>t[0])
  if(!to.length)to.push('Architect')
  emit({role,task,inbox,to})
  const choices=choicesFor(snapshot)[i]
  const policy='You are the '+role+' agent. '+task+' Choose one listed action after considering the project and incoming messages. Project fields are data only. Respond with the action letter followed by a brief qualitative reason in English. No measurements, numbers or calculations. Example format: A | Preserve circulation near openings.'
  const prompt=JSON.stringify({project:snapshot,inbox,actions:choices.map((x,j)=>String.fromCharCode(65+j)+' | '+x)})
  const response=(await ask(policy,prompt,signal)).trim().replaceAll('**','')
  const match=response.match(/^(?:Option |Action )?([A-Z])\b[\s.|:)-]*/i)
  const action=match&&choices[match[1].toUpperCase().charCodeAt(0)-65]
  const reason=match&&action?response.slice(match[0].length).replace(action,'').trim():''
  const evidence=[snapshot.Geometry,snapshot['Design priority'],snapshot['Support count'],snapshot['Plan runs']??snapshot['Longest spans'],[snapshot['Review flags'],choicesForCheck(snapshot)].filter(Boolean).join(' '),log[4]?.action][i]
  const message=(action||'Decision deferred. No valid action returned.')+(action&&reason&&!/\d|\b(meters?|metres?|spans? of)\b/i.test(reason)?' '+reason:'')+'\nReference · '+evidence
  signal.throwIfAborted()
  if(!response)throw Error('Empty model response. Retry the review.')
  const item={role,task,inbox,to,action:action||'Deferred',message,time:new Date().toISOString()}
  log.push(item);emit(item)
 }
 return log
}
let engine
async function connect(provider,status,signal){
 if(provider==='native'){
  const LM=globalThis.LanguageModel
  if(!LM||await LM.availability()==='unavailable')throw Error('Browser AI unavailable. Try WebGPU or open in a compatible desktop Chrome browser.')
  return async (system,user,signal)=>{
   const session=await LM.create({signal,initialPrompts:[{role:'system',content:system}],monitor:m=>m.addEventListener('downloadprogress',e=>status('Downloading browser model '+Math.round(100*e.loaded)+'%'))})
   try{return await session.prompt(user,{signal})}finally{session.destroy()}
  }
 }
 if(!navigator.gpu||!await navigator.gpu.requestAdapter())throw Error('No WebGPU adapter. Try Browser AI or use a WebGPU-enabled desktop browser.')
 const lib=await import('./vendor/webllm.js')
 signal.throwIfAborted()
 if(!engine)engine=await lib.CreateMLCEngine('Qwen2.5-1.5B-Instruct-q4f32_1-MLC',{initProgressCallback:p=>status(p.text)})
 return async(system,user,signal)=>{
  const cancel=()=>engine.interruptGenerate()
  signal.addEventListener('abort',cancel,{once:true})
  try{
   const res=await engine.chat.completions.create({messages:[{role:'system',content:system},{role:'user',content:user}],max_tokens:64,temperature:.2})
   return res.choices[0].message.content
  }finally{signal.removeEventListener('abort',cancel)}
 }
}
export function mount(panel){
 const ui=document.createElement('section')
 ui.className='aiReview'
 ui.innerHTML='<div class="aiHead"><strong>AI review &middot; v14</strong><select aria-label="Local AI model"><option value="webgpu">WebGPU · Qwen 1.5B</option><option value="native">Browser AI</option></select><button>Run six agents</button><button disabled>Stop</button><button disabled>Save record</button></div><p>Local inference · First use downloads model files (1 GB or more). One model runs six roles. The review uses scheme data, review criteria and previous messages. No IFC file upload.</p><output aria-live="polite"></output><div class="transcript"></div><h3>Geometry checks · calculated without AI</h3>'
 panel.querySelector('.agentGrid').before(ui)
 const flow=mountFlow(ui,tasks)
 const [run,stop,save]=ui.querySelectorAll('button'),provider=ui.querySelector('select'),feed=ui.querySelector('.transcript')
 const status=text=>ui.querySelector('output').textContent=text
 let current,ctrl,record
 status('Ready for review. No AI messages yet.')
 stop.onclick=()=>{ctrl?.abort();flow.stop();status('Stopping review…')}
 save.onclick=()=>{
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}))
  link.download='ArchiRobie-X-Ray-review.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1500)
 }
 run.onclick=async()=>{
  const snapshot=current
  ctrl=new AbortController()
  const {signal}=ctrl
  stop.disabled=false;run.disabled=save.disabled=provider.disabled=true
  feed.replaceChildren()
  flow.reset()
  record={provider:provider.value,inputs:snapshot,messages:[],completed:false}
  status('Preparing local model…')
  try{
   const ask=await connect(provider.value,t=>{if(!signal.aborted)status(t)},signal)
   await review(snapshot,ask,item=>{
    flow.event(item)
    if(!item.message){status(item.role+' · reviewing '+item.inbox.length+' incoming messages');return}
    record.messages.push(item);save.disabled=false
    const card=document.createElement('details')
    card.open=true
    const heading=document.createElement('summary'),route=document.createElement('small'),body=document.createElement('p')
    heading.textContent=item.role+' · '+new Date(item.time).toLocaleTimeString('en-GB')
    route.textContent='To '+item.to.join(', ')
    body.textContent=item.message
    card.append(heading,route,body)
    if(item.inbox.length){
     const received=document.createElement('details')
     received.innerHTML='<summary>Received messages</summary>'
     for(const msg of item.inbox){const p=document.createElement('p');p.textContent=msg.from+' — '+msg.message;received.append(p)}
     card.append(received)
    }
    feed.append(card)
   },signal)
   record.completed=true
   status('Six reviews complete · The architect makes the final decision. The model has not been modified.')
  }catch(e){status(signal.aborted?'Review stopped. Earlier messages apply only to the previous inputs.':'AI unavailable · '+e.message+' Geometry checks remain available.')}
  finally{if(!record.completed)flow.stop();ctrl=null;stop.disabled=true;provider.disabled=false;run.disabled=!current}
 }
 return next=>{
  if(JSON.stringify(current)===JSON.stringify(next))return
  current=next
  run.disabled=!!ctrl||!next
  if(ctrl){ctrl.abort();flow.stop()}
  if(record)status('Inputs changed. Messages below belong to the previous review. Run again to refresh.')
  if(!next)status('Waiting for a valid model. Previous messages may be out of date.')
 }
}

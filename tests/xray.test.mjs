import test from 'node:test'
import assert from 'node:assert/strict'
import {loadProject} from '../apps/xray/demo.js'
import {designGeometry,designRoofs,traceSlabs} from '../apps/xray/ifc-design.js'
import {describeLevels,buildPlan} from '../apps/xray/ifc-pilot.js'
import {evaluate} from '../apps/xray/agents.js'
import {review} from '../apps/xray/review.js'

function fixture(){
  const model=loadProject()
  const [roof]=designRoofs(model)
  const [level]=describeLevels(model)
  const options=designGeometry(roof,level.elevation,buildPlan(model,level))
  return {model,roof,options}
}

test('eight roof studies produce finite geometry and distinct support layouts',()=>{
  const {model,roof,options}=fixture()
  traceSlabs(model,roof,options)
  assert.equal(Object.keys(options).length,8)
  assert.equal(options.concrete.interior,4)
  assert.equal(options.radial.interior,1)
  for(const v of Object.values(options)){
    assert.ok(v.lines.length && v.lines.every(l=>l.points.flat().every(Number.isFinite)))
    assert.ok(v.supports.length && v.supports.every(s=>s.inPlan && s.hit?.h===0))
  }
})

test('missing slab stays unresolved',()=>{
  const {model,roof,options}=fixture()
  model.elements=[roof]
  traceSlabs(model,roof,options)
  assert.ok(options.perimeter.supports.every(s=>!s.hit))
})

test('fixed responses route each selected study through the six roles',async()=>{
  const {model,roof,options}=fixture()
  traceSlabs(model,roof,options)
  for(const v of Object.values(options)){
    const data=Object.fromEntries(evaluate({options,id:v.id,goal:'clear',geometry:v.trace}))
    data.schemes=Object.values(options).map(x=>({label:x.label,span:x.span,inside:x.interior,selected:v===x,check:x.check}))
    const events=[]
    const log=await review(data,async()=>'A | Review geometry',e=>events.push(e),new AbortController().signal)
    assert.equal(events.length,12)
    assert.deepEqual(log.map(x=>x.inbox.length),[0,1,2,2,3,4])
    assert.ok(log[4].message.includes(v.check))
    assert.deepEqual(log[5].to,['Architect'])
  }
})

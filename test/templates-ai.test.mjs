import { test } from 'node:test'
import assert from 'node:assert/strict'
import { open, register, get, tx } from '../core.mjs'
import { createOffer } from '../operations.mjs'
import { readTemplates, saveVersion, approveVersion, campaignTemplate } from '../templates.mjs'
import { configuredAI, generateDrafts, aiStatus } from '../ai.mjs'

function setup(t) {
  const db=open(':memory:')
  t.after(()=>db.close())
  const user=email=>get(db,'SELECT id,org,role FROM users WHERE id=?',register(db,{email,name:'Fixture',password:'fixture-password'}))
  const owner=user('owner@example.test')
  const other=user('other@example.test')
  const offer=createOffer(db,owner.org,{title:'Service',description:'Verified service description',price:1000,starts:'2020-01-01',ends:'2099-01-01'})
  const category=get(db,'SELECT id FROM categories WHERE org=? LIMIT 1',owner.org).id
  const data={offer,category,channel:'sms',language:'en',tone:'formal'}
  const output={complete:true,tokens:83,text:JSON.stringify({variants:['Greetings {{business_name}}, explore {{offer_name}}.','See our {{offer_name}} offer.']})}
  const config={org:owner.org,provider:'fixture',model:'test',limit:10000,generate:async()=>output}
  return {db,owner,other,data,output,config}
}
test('template versions are tenant-scoped and preserve approved content for campaigns',t=>{
  const {db,owner,other}=setup(t)
  const draft=tx(db,()=>saveVersion(db,owner.org,{name:'Offer',channel:'sms',language:'sq',body:'Hello {{business_name}}'}))
  const data={template_id:draft.id,template_version:1,channel:'sms'}
  assert.throws(()=>campaignTemplate(db,owner.org,data),/approved version/)
  assert.throws(()=>tx(db,()=>approveVersion(db,other,{template:draft.id,version:1})),{status:409})
  tx(db,()=>approveVersion(db,owner,{template:draft.id,version:1}))
  const next=tx(db,()=>saveVersion(db,owner.org,{template:draft.id,body:'Updated copy'}))
  assert.equal(next.version,2)
  assert.equal(campaignTemplate(db,owner.org,data).body,'Hello {{business_name}}')
  assert.throws(()=>campaignTemplate(db,owner.org,{...data,template_version:2}),/approved version/)
  assert.throws(()=>campaignTemplate(db,owner.org,{...data,channel:'viber'}),/approved version/)
  assert.throws(()=>campaignTemplate(db,other.org,data),/approved version/)
  assert.equal(readTemplates(db,other.org).length,0)
})
test('generation uses verified offer facts, saves measured usage and caches by approved tenant',async t=>{
  const {db,owner,other,data,output,config}=setup(t)
  let calls=0
  config.generate=async input=>{
    calls++
    assert.deepEqual(input.offer,{title:'Service',description:'Verified service description'})
    assert.equal(input.placeholders.includes('offer_link'),false)
    assert.equal(input.placeholders.includes('phone_number'),false)
    return output
  }
  await assert.rejects(generateDrafts(db,other,config,data),{status:403})
  const fresh=await generateDrafts(db,owner,config,data)
  assert.equal(fresh.cached,false)
  assert.equal(fresh.variants.length,2)
  assert.equal((await generateDrafts(db,owner,config,data)).cached,true)
  assert.equal(calls,1)
  assert.equal(aiStatus(db,owner.org,config).used,83)
  assert.equal(aiStatus(db,other.org,config).enabled,false)
  assert.equal(readTemplates(db,owner.org).length,0)
})
test('concurrent duplicate requests and monthly reservations guard provider calls',async t=>{
  const {db,owner,data,output,config}=setup(t)
  let finish
  config.limit=3300
  config.generate=()=>new Promise(resolve=>{finish=resolve})
  const pending=generateDrafts(db,owner,config,data)
  await assert.rejects(generateDrafts(db,owner,config,data),{status:409})
  await assert.rejects(generateDrafts(db,owner,config,{...data,tone:'friendly'}),{status:429})
  finish(output)
  assert.equal((await pending).cached,false)
})
test('rejects unsupported template variables and caches only valid model output',async t=>{
  const {db,owner,data,config,output}=setup(t)
  config.generate=async()=>({...output,text:JSON.stringify({variants:['Call {{phone_number}}','Second variant']})})
  await assert.rejects(generateDrafts(db,owner,config,data),{status:502})
  assert.equal(aiStatus(db,owner.org,config).used,83)
  config.generate=async()=>output
  assert.equal((await generateDrafts(db,owner,config,data)).cached,false)
  assert.equal(aiStatus(db,owner.org,config).used,166)
})
test('OpenAI adapter is disabled by default and honors request bounds with an injected transport',async()=>{
  assert.equal(configuredAI({}),null)
  const config=configuredAI({AI_PROVIDER:'openai',AI_AUTHORIZED_ORG:'test-org',AI_OPENAI_MODEL:'fixture-model',
    AI_OPENAI_API_KEY:'fixture-placeholder',AI_MONTHLY_TOKEN_LIMIT:'10000'},async(url,options)=>{
      const body=JSON.parse(options.body)
      assert.equal(url,'https://api.openai.com/v1/responses')
      assert.equal(body.store,false)
      assert.equal(body.max_output_tokens,1200)
      assert.equal(body.text.format.strict,true)
      return {ok:true,json:async()=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:'{}'}]}],usage:{total_tokens:25}})}
    })
  assert.deepEqual(await config.generate({example:true}),{complete:true,tokens:25,text:'{}'})
})

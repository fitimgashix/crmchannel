import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { open,register,get,run,id,createBusiness,createContact,consent,eligible,campaignPlan,planDigest,approve,tick } from '../core.mjs'
import { verifyCallback,recordTransport,inbox,messages,reports,csvReport,createOffer,createDeal,moveDeal,createWorkflow,toggleWorkflow,completeTask } from '../operations.mjs'

function fixture(t) {
  const db=open(':memory:')
  t.after(()=>db.close())
  const registerUser = (email) => get(db,'SELECT id,org,role FROM users WHERE id=?',register(db,{name:'Test org',email,password:'fixture-pass-2026'}))
  const user=registerUser('owner@example.test')
  const other=registerUser('outsider@example.test')
  const business=createBusiness(db,user.org,{name:'Fixture',country:'AL'})
  const contact=createContact(db,user.org,{business,name:'Fixture',phone:'+12025550100',source:'Test fixture'})
  const now=Date.now()
  const campaign=id()
  consent(db,user.org,{contact,channel:'sms',active:true,evidence:'Test fixture'})
  run(db,`INSERT INTO campaigns(org,id,name,channel,template,status,due,expires,budget)
    VALUES(?,?,?,'sms',?,'draft',?,?,20)`,user.org,campaign,'=campaign','Hi {{business_name}}',now,now+60000)
  approve(db,user,campaign,planDigest(campaignPlan(db,user.org,get(db,'SELECT * FROM campaigns WHERE id=?',campaign))),now)
  tick(db,now)
  return {db,user,other,business,contact,campaign,now,job:get(db,'SELECT id FROM jobs WHERE campaign=?',campaign).id}
}
test('simulator signatures authenticate the exact body and expire',()=>{
  const secret='fixture-secret-at-least-32-characters'
  const now=Date.now(), timestamp=String(now), raw=Buffer.from('{"example":true}')
  const signature=createHmac('sha256',secret).update(timestamp+'.').update(raw).digest('hex')
  assert.equal(verifyCallback(secret,signature,timestamp,raw,now),true)
  assert.equal(verifyCallback(secret,signature,timestamp,raw,now+300001),false)
  assert.equal(verifyCallback(secret,signature,timestamp,Buffer.from('{"example":false}'),now),false)
})
test('delivery projection is replay-safe, tenant-scoped and monotonic on late callbacks',t=>{
  const f=fixture(t)
  assert.equal(messages(f.db,f.user.org)[0].status,'SUBMITTED')
  assert.equal(reports(f.db,f.user.org)[0].unknown,1)
  const read={job:f.job,ref:'rd',kind:'READ',occurred:f.now+10}
  assert.throws(()=>recordTransport(f.db,f.other,read,f.now+10),{status:404})
  assert.deepEqual(recordTransport(f.db,f.user,read,f.now+10),{duplicate:false})
  assert.deepEqual(recordTransport(f.db,f.user,read,f.now+20),{duplicate:true})
  recordTransport(f.db,f.user,{job:f.job,ref:'dl',kind:'DELIVERED',occurred:f.now+5},f.now+25)
  recordTransport(f.db,f.user,{job:f.job,ref:'un',kind:'UNDELIVERED',occurred:f.now+20},f.now+30)
  assert.throws(()=>recordTransport(f.db,f.user,{...read,kind:'DELIVERED'},f.now+40),{status:409})
  assert.equal(messages(f.db,f.user.org)[0].status,'READ')
  const [report]=reports(f.db,f.user.org)
  assert.deepEqual([report.submitted,report.delivered,report.read,report.unknown,report.undelivered],[1,1,1,0,0])
  assert.match(csvReport([report]),/"'=campaign"/)
})
test('simulator STOP response records channel withdrawal and persists across replay or older replies',t=>{
  const f=fixture(t)
  const stop={job:f.job,ref:'stop',kind:'REPLY',body:'STOP',occurred:f.now+20}
  recordTransport(f.db,f.user,stop,f.now+20)
  recordTransport(f.db,f.user,stop,f.now+30)
  recordTransport(f.db,f.user,{job:f.job,ref:'other',kind:'REPLY',body:'Hello',occurred:f.now+10},f.now+40)
  assert.equal(eligible(f.db,f.user.org,f.contact,'sms'),false)
  assert.equal(inbox(f.db,f.user.org).length,2)
  assert.equal(inbox(f.db,f.user.org)[0].state,'OPTED_OUT')
  assert.equal(inbox(f.db,f.other.org).length,0)
  assert.equal(reports(f.db,f.user.org)[0].replied,1)
  assert.equal(get(f.db,'SELECT count(*) AS n FROM consent_events WHERE active=0').n,1)
})
test('offers render verified data and sales stage edits remain tenant-scoped',t=>{
  const f=fixture(t)
  const offer=createOffer(f.db,f.user.org,{title:'Catalogue',description:'Fixture details',price:850,original:1000,starts:new Date(f.now-500).toISOString(),ends:new Date(f.now+60000).toISOString(),url:'https://example.test'})
  const campaign=get(f.db,'SELECT * FROM campaigns WHERE id=?',f.campaign)
  assert.throws(()=>createDeal(f.db,f.other.org,{title:'Invalid',business:f.business,offer,value:850}),/FOREIGN KEY/)
  const deal=createDeal(f.db,f.user.org,{title:'Fixture deal',business:f.business,offer,value:850})
  assert.throws(()=>moveDeal(f.db,f.other.org,deal,'converted'),{status:404})
  moveDeal(f.db,f.user.org,deal,'converted')
  assert.equal(get(f.db,'SELECT stage FROM deals WHERE id=?',deal).stage,'converted')
  run(f.db,'INSERT INTO campaign_offers VALUES(?,?,?)',f.user.org,f.campaign,offer)
  const [plan]=campaignPlan(f.db,f.user.org,{...campaign,template:'{{offer_name}} {{discount}} {{offer_link}}'}).planned
  assert.match(plan.body,/^Catalogue 15\s?% https:\/\/example.test$/u)
})
test('task workflows are scoped, channel-filtered and create one task per job and rule',t=>{
  const f=fixture(t)
  const options={name:'Follow up',trigger:'REPLY',channel:'sms',task:'Call back',delay:5}
  const enabled=createWorkflow(f.db,f.user.org,options)
  const disabled=createWorkflow(f.db,f.user.org,options)
  createWorkflow(f.db,f.user.org,{...options,channel:'viber'})
  createWorkflow(f.db,f.other.org,options)
  toggleWorkflow(f.db,f.user.org,{id:disabled,enabled:false})
  const reply={job:f.job,kind:'REPLY',body:'Could you call?',occurred:f.now+1}
  recordTransport(f.db,f.user,{...reply,ref:'one'},f.now+1)
  recordTransport(f.db,f.user,{...reply,ref:'two'},f.now+2)
  const task=get(f.db,'SELECT * FROM sales_tasks')
  assert.equal(task.workflow,enabled)
  assert.equal(task.due,f.now+1+300000)
  assert.equal(get(f.db,'SELECT count(*) AS n FROM sales_tasks').n,1)
  assert.throws(()=>completeTask(f.db,f.other.org,{id:task.id}),{status:404})
  completeTask(f.db,f.user.org,{id:task.id})
  assert.ok(get(f.db,'SELECT completed FROM sales_tasks').completed)
})

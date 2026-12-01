import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { open,register,get,all,run,id,createBusiness,createContact,consent,campaignPlan,planDigest,approve,tick,changeCampaign,smsSegments,validateRule,matches } from '../core.mjs'
import { importContacts } from '../imports.mjs'

function fixture(t, persistent=false) {
  const folder = persistent ? mkdtempSync(join(tmpdir(),'lidhja-test-')) : null
  const path = folder ? join(folder,'test.db') : ':memory:'
  const db=open(path)
  t.after(()=>{db.close();if(folder)rmSync(folder,{recursive:true,force:true})})
  const owner = get(db,'SELECT id,org,role FROM users WHERE id=?',register(db,{name:'Sandbox fixture',email:'owner@example.test',password:'test-password-24'}))
  const business=createBusiness(db,owner.org,{name:'Fixture',country:'XK',city:'Prishtina'})
  const contact=createContact(db,owner.org,{business,name:'Test fixture',phone:'+12025550100',source:'Test fixture'})
  const permit = (active,channel='sms')=>consent(db,owner.org,{contact,channel,active,evidence:'Test fixture'})
  const now=Date.now()
  const campaign = (budget=50) => {
    const key=id()
    run(db,"INSERT INTO campaigns(org,id,name,channel,template,status,due,expires,budget) VALUES(?,?,?,'sms',?,'draft',?,?,?)",owner.org,key,'Fixture','Hello {{business_name}}',now,now+5000,budget)
    return key
  }
  const revision = key => planDigest(campaignPlan(db,owner.org,get(db,'SELECT * FROM campaigns WHERE id=?',key)))
  return {db,path,owner,business,contact,permit,campaign,revision,now}
}
test('persistent dispatch survives reopening the database and records no delivery or read',t=>{
  const f=fixture(t,true)
  f.permit(true)
  const key=f.campaign()
  approve(f.db,f.owner,key,f.revision(key),f.now)
  const first=open(f.path)
  assert.equal(tick(first,f.now),true)
  first.close()
  const restarted=open(f.path)
  try {
    assert.equal(tick(restarted,f.now),false)
    assert.deepEqual(all(restarted,'SELECT status FROM message_events').map(x=>x.status),['SUBMITTED'])
    assert.equal(get(restarted,'SELECT spent FROM campaigns').spent,5)
  } finally {restarted.close()}
})
test('consent withdrawal after approval suppresses submission and costs zero',t=>{
  const f=fixture(t)
  f.permit(true)
  const key=f.campaign()
  approve(f.db,f.owner,key,f.revision(key),f.now)
  f.permit(false,'all')
  assert.equal(tick(f.db,f.now),true)
  assert.equal(get(f.db,'SELECT status FROM jobs').status,'SUPPRESSED')
  assert.equal(get(f.db,'SELECT spent FROM campaigns').spent,0)
})
test('rejects over-budget and stale approval snapshots',t=>{
  const f=fixture(t)
  f.permit(true)
  const under=f.campaign(1)
  assert.throws(()=>approve(f.db,f.owner,under,f.revision(under),f.now),{status:409})
  const key=f.campaign()
  const previous=f.revision(key)
  f.permit(false)
  assert.throws(()=>approve(f.db,f.owner,key,previous,f.now),/Audience changed/)
  assert.equal(all(f.db,'SELECT * FROM jobs').length,0)
})
test('cancellation and expiry stop queued messages',t=>{
  const f=fixture(t)
  f.permit(true)
  const cancelled=f.campaign(), expired=f.campaign()
  approve(f.db,f.owner,cancelled,f.revision(cancelled),f.now)
  approve(f.db,f.owner,expired,f.revision(expired),f.now)
  changeCampaign(f.db,f.owner,cancelled,'cancel')
  changeCampaign(f.db,f.owner,expired,'pause')
  assert.equal(tick(f.db,f.now),false)
  assert.equal(tick(f.db,f.now+5000),true)
  assert.deepEqual(all(f.db,'SELECT status FROM jobs ORDER BY status').map(x=>x.status),['CANCELLED','EXPIRED'])
})
test('database prevents cross-tenant foreign references and campaign activation',t=>{
  const f=fixture(t)
  const other=get(f.db,'SELECT id,org,role FROM users WHERE id=?',register(f.db,{name:'Second fixture',email:'other@example.test',password:'test-password-24'}))
  assert.throws(()=>createContact(f.db,other.org,{business:f.business}),{status:404})
  assert.throws(()=>consent(f.db,other.org,{contact:f.contact,channel:'sms',active:true,evidence:'Fixture'}),/FOREIGN KEY/)
  assert.throws(()=>approve(f.db,other,f.campaign(),'anything',f.now),{status:409})
})
test('CSV preview is side effect free and an invalid commit is atomic',t=>{
  const f=fixture(t)
  const data={csv:'full name,phone\n"Sample, Contact",+12025550101\nDuplicate,+12025550100',mapping:{name:'full name'},business:f.business,source:'Fixture'}
  const preview=importContacts(f.db,f.owner,data,true)
  assert.equal(preview.accepted,1)
  assert.equal(preview.errors[0].row,3)
  assert.throws(()=>importContacts(f.db,f.owner,data,false),{status:422})
  assert.equal(all(f.db,'SELECT * FROM contacts').length,1)
  assert.equal(importContacts(f.db,f.owner,{...data,csv:data.csv.split('\n').slice(0,2).join('\n')},false).accepted,1)
  assert.equal(all(f.db,'SELECT * FROM consent_events').length,0)
})
test('nested filters and SMS encoding boundaries',()=>{
  const eq={op:'eq',field:'city',value:'Prishtina'}
  const rule={op:'and',rules:[eq,{op:'not',rules:[{op:'eq',field:'country',value:'AL'}]}]}
  validateRule(rule)
  assert.equal(matches(rule,{city:'prishtina',country:'XK'}),true)
  assert.equal(matches(rule,{city:'Prishtina',country:'AL'}),false)
  assert.equal(smsSegments('a'.repeat(160)),1)
  assert.equal(smsSegments('a'.repeat(161)),2)
  assert.equal(smsSegments('€'.repeat(81)),2)
  assert.equal(smsSegments('ë'.repeat(71)),2)
})
test('concurrent independent workers obey the database budget and job uniqueness',async t=>{
  const f=fixture(t,true)
  f.permit(true)
  for (let i=1;i<=8;i++) {
    const contact=createContact(f.db,f.owner.org,{business:f.business,name:'Fixture '+i,phone:'+1202555010'+i,source:'Test fixture'})
    consent(f.db,f.owner.org,{contact,channel:'sms',active:true,evidence:'Test fixture'})
  }
  const key=f.campaign(45)
  approve(f.db,f.owner,key,f.revision(key),f.now)
  const {Worker}=await import('node:worker_threads')
  const script = `
    import { workerData } from 'node:worker_threads'
    import { open,tick } from ${JSON.stringify(new URL('../core.mjs',import.meta.url).href)}
    const db=open(workerData.path)
    while(tick(db,workerData.now)) {}
    db.close()
  `
  await Promise.all(Array.from({length:4},()=>new Promise((resolve,reject)=>{
    const worker = new Worker(script,{eval:true,workerData:{path:f.path,now:f.now}})
    worker.on('error',reject)
    worker.on('exit',code=>code===0?resolve():reject(new Error('Worker exited '+code)))
  })))
  assert.equal(get(f.db,'SELECT spent FROM campaigns').spent,45)
  assert.equal(get(f.db,"SELECT count(*) total FROM message_events WHERE status='SUBMITTED'").total,9)
})

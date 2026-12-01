import { createHmac, timingSafeEqual } from 'node:crypto'
import { get, all, run, tx, id, field, requireThat, audit, consent, channels } from './core.mjs'

export const deliveryKinds = ['DELIVERED','READ','UNDELIVERED','DELIVERY_UNKNOWN','REPLY']
export const conversationStates = ['REPLIED','INTERESTED','NOT_INTERESTED','FOLLOW_UP_REQUIRED','CONVERTED','OPTED_OUT']
export const dealStages = ['potential','eligible','scheduled','sent','replied','interested','meeting','quotation','negotiation','converted','lost','blocked']
const optOut = /^(stop|stopall|unsubscribe|cancel|end|quit|ndal|çregjistrohu|mos më shkruani)[.!]?$/iu

export function verifyCallback(secret, signature, timestamp, raw, now = Date.now()) {
  if (typeof secret !== 'string' || secret.length < 32 || typeof timestamp !== 'string' ||
      !/^\d{13}$/.test(timestamp) || Math.abs(now-Number(timestamp)) > 300000 ||
      typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) return false
  const expected = createHmac('sha256',secret).update(timestamp+'.').update(raw).digest()
  return timingSafeEqual(Buffer.from(signature,'hex'),expected)
}

export function recordTransport(db, actor, data, now = Date.now()) {
  const jobId = field(data.job,36)
  const ref = field(data.ref,100)
  const kind = data.kind
  const occurred = data.occurred ?? now
  requireThat(deliveryKinds.includes(kind) && Number.isSafeInteger(occurred) && occurred > 0 && occurred <= now,
    'Ngjarje e pavlefshme / Invalid event')
  const message = kind === 'REPLY' ? field(data.body,2000) : null
  return tx(db, () => {
    const job = get(db,`SELECT j.*,c.channel,e.at AS submitted_at FROM jobs j
      JOIN campaigns c ON c.org=j.org AND c.id=j.campaign
      JOIN message_events e ON e.job=j.id AND e.status='SUBMITTED' WHERE j.id=? AND j.org=?`,jobId,actor.org)
    requireThat(job,'Mesazhi mungon / Submission not found',404)
    requireThat(occurred >= job.submitted_at,'Ngjarja paraprin dërgimin / Event predates submission')
    const previous = get(db,'SELECT job,kind,occurred,body FROM transport_events WHERE org=? AND ref=?',actor.org,ref)
    if (previous) {
      requireThat(previous.job === jobId && previous.kind === kind && previous.body === message &&
        (data.occurred == null || previous.occurred === occurred),'Identifikues ngjarjeje në përdorim / Event identifier conflict',409)
      return {duplicate:true}
    }
    run(db,'INSERT INTO transport_events VALUES(?,?,?,?,?,?,?)',actor.org,jobId,ref,kind,occurred,now,message)
    const withdrawal = kind === 'REPLY' && optOut.test(message)
    if (kind === 'REPLY') {
      const active = get(db,`SELECT active,channel FROM consent_events WHERE org=? AND contact=? AND channel IN (?, 'all') ORDER BY seq DESC LIMIT 1`,actor.org,job.contact,job.channel)
      if (withdrawal && (!active || active.active)) {
        consent(db,actor.org,{contact:job.contact,channel:job.channel,active:false,evidence:'Sandbox reply ' + ref})
      }
      if (withdrawal) {
        setState(db,actor.org,job.contact,job.channel,'OPTED_OUT',now)
      } else {
        run(db,`INSERT INTO conversation_states VALUES(?,?,?,'REPLIED',?)
          ON CONFLICT(org,contact,channel) DO UPDATE SET state='REPLIED',updated=excluded.updated
          WHERE conversation_states.state NOT IN ('OPTED_OUT','CONVERTED') AND conversation_states.updated<=excluded.updated`,
        actor.org,job.contact,job.channel,occurred)
      }
    }
    applyWorkflows(db,actor.org,job,withdrawal ? 'OPTED_OUT' : kind,now)
    audit(db,actor.org,actor.id,'sandbox.transport.' + kind.toLowerCase(),jobId,now)
    return {duplicate:false}
  })
}
function setState(db,org,contact,channel,state,now) {
  run(db,`INSERT INTO conversation_states VALUES(?,?,?,?,?)
    ON CONFLICT(org,contact,channel) DO UPDATE SET state=excluded.state,updated=excluded.updated`,org,contact,channel,state,now)
}
export function updateConversation(db,user,data) {
  const {contact,channel,state} = data
  requireThat(typeof contact === 'string' && channels.includes(channel) && conversationStates.includes(state),'Status i pavlefshëm / Invalid status')
  return tx(db, () => {
    const previous = get(db,'SELECT state FROM conversation_states WHERE org=? AND contact=? AND channel=?',user.org,contact,channel)
    requireThat(previous,'Biseda mungon / Conversation not found',404)
    if (state === 'OPTED_OUT') consent(db,user.org,{contact,channel,active:false,evidence:field(data.evidence,1000)})
    setState(db,user.org,contact,channel,state,Date.now())
    audit(db,user.org,user.id,'conversation.update',contact)
    return {ok:true}
  })
}
export function inbox(db,org) {
  return all(db,`SELECT e.ref,e.body,e.occurred,j.id AS job,c.channel,ct.id AS contact,ct.name,b.name AS business,s.state
    FROM transport_events e JOIN jobs j ON j.org=e.org AND j.id=e.job
    JOIN campaigns c ON c.org=j.org AND c.id=j.campaign JOIN contacts ct ON ct.org=j.org AND ct.id=j.contact
    JOIN businesses b ON b.org=ct.org AND b.id=ct.business
    JOIN conversation_states s ON s.org=ct.org AND s.contact=ct.id AND s.channel=c.channel
    WHERE e.org=? AND e.kind='REPLY' ORDER BY e.occurred DESC LIMIT 250`,org)
}
export function messages(db,org) {
  return all(db,`SELECT j.id,j.status AS submission_status,j.cost,j.body,c.name campaign,c.channel,ct.name contact,
    coalesce((SELECT e.kind FROM transport_events e WHERE e.org=j.org AND e.job=j.id AND e.kind!='REPLY'
      ORDER BY CASE e.kind WHEN 'READ' THEN 3 WHEN 'DELIVERED' THEN 2 ELSE 1 END DESC,e.occurred DESC,e.ref DESC LIMIT 1),j.status) AS status,
    (SELECT max(at) FROM message_events WHERE job=j.id) AS at
    FROM jobs j JOIN campaigns c ON c.org=j.org AND c.id=j.campaign JOIN contacts ct ON ct.org=j.org AND ct.id=j.contact
    WHERE j.org=? ORDER BY at DESC,j.id LIMIT 250`,org)
}
export function reports(db,org) {
  return all(db,`WITH per_job AS (
    SELECT j.org,j.campaign,j.status,
      max(e.kind IN ('DELIVERED','READ')) AS delivered,max(e.kind='READ') AS read,
      max(e.kind='REPLY') AS replied,
      (SELECT t.kind FROM transport_events t WHERE t.org=j.org AND t.job=j.id AND t.kind IN ('UNDELIVERED','DELIVERY_UNKNOWN')
        ORDER BY t.occurred DESC,t.ref DESC LIMIT 1) AS failure
    FROM jobs j LEFT JOIN transport_events e ON e.org=j.org AND e.job=j.id
    WHERE j.org=? GROUP BY j.id
  )
  SELECT c.id,c.name,c.channel,c.status,c.spent,c.budget,a.estimated,count(j.campaign) AS queued_total,
    sum(CASE WHEN j.status='SUBMITTED' THEN 1 ELSE 0 END) AS submitted,
    coalesce(sum(j.delivered),0) AS delivered,coalesce(sum(j.read),0) AS read,
    coalesce(sum(j.replied),0) AS replied,
    sum(CASE WHEN j.status='SUBMITTED' AND coalesce(j.delivered,0)=0 AND j.failure='UNDELIVERED' THEN 1 ELSE 0 END) AS undelivered,
    sum(CASE WHEN j.status='SUBMITTED' AND coalesce(j.delivered,0)=0 AND (j.failure IS NULL OR j.failure='DELIVERY_UNKNOWN') THEN 1 ELSE 0 END) AS unknown,
    sum(CASE WHEN j.status='SUPPRESSED' THEN 1 ELSE 0 END) AS suppressed
  FROM campaigns c LEFT JOIN per_job j ON j.org=c.org AND j.campaign=c.id
  LEFT JOIN approvals a ON a.org=c.org AND a.campaign=c.id WHERE c.org=? GROUP BY c.org,c.id ORDER BY c.due DESC`,org,org)
}
export function csvReport(rows) {
  const columns = ['name','channel','status','queued_total','submitted','delivered','read','replied','undelivered','unknown','suppressed','estimated','spent','budget']
  const escape = value => {
    let text = String(value ?? '')
    if (/^[\s\uFEFF]*[=+@-]|^[\r\n\t]/u.test(text)) text = "'" + text
    return '"' + text.replaceAll('"','""') + '"'
  }
  return [columns.join(','),...rows.map(row=>columns.map(key=>escape(row[key])).join(','))].join('\r\n') + '\r\n'
}
const money = value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000000
export function createOffer(db,org,data) {
  const key = id()
  const starts = Date.parse(data.starts)
  const ends = Date.parse(data.ends)
  requireThat(money(data.price) && (data.original == null || money(data.original) && data.original >= data.price) && ends > starts,'Çmim ose periudhë e pavlefshme / Invalid pricing or period')
  const url = field(data.url,1000,true)
  if (url) {
    let parsed
    try { parsed = new URL(url) } catch {}
    requireThat(parsed?.protocol === 'https:' && !parsed.username && !parsed.password,'Kërkohet lidhje HTTPS / HTTPS link required')
  }
  run(db,'INSERT INTO offers VALUES(?,?,?,?,?,?,?,?,?,?)',org,key,field(data.title),field(data.description,3000),data.price,data.original ?? null,starts,ends,url,field(data.terms,2000,true))
  return key
}
export function createDeal(db,org,data) {
  const key = id()
  requireThat(money(data.value),'Vlerë e pavlefshme / Invalid value')
  const closing = data.closing ? Date.parse(data.closing) : null
  requireThat(closing === null || Number.isFinite(closing),'Datë e pavlefshme / Invalid date')
  run(db,"INSERT INTO deals VALUES(?,?,?,?,?,'potential',?,?,?)",org,key,field(data.business,36),field(data.offer,36,true),field(data.title),data.value,closing,Date.now())
  return key
}
export function moveDeal(db,org,key,stage) {
  requireThat(dealStages.includes(stage),'Fazë e pavlefshme / Invalid stage')
  const result = run(db,'UPDATE deals SET stage=?,updated=? WHERE org=? AND id=?',stage,Date.now(),org,key)
  requireThat(result.changes,'Mundësia mungon / Deal not found',404)
  return key
}

const workflowTriggers = ['REPLY','DELIVERED','UNDELIVERED','OPTED_OUT']
export function createWorkflow(db,org,data) {
  const key = id()
  const channel = field(data.channel,20,true)
  requireThat(workflowTriggers.includes(data.trigger) && (channel===null || channels.includes(channel)) &&
    Number.isSafeInteger(data.delay) && data.delay>=0 && data.delay<=10080,'Rregull i pavlefshëm / Invalid workflow rule')
  run(db,'INSERT INTO workflow_rules(org,id,name,trigger,channel,task_title,delay_minutes) VALUES(?,?,?,?,?,?,?)',
    org,key,field(data.name),data.trigger,channel,field(data.task),data.delay)
  return key
}
export function toggleWorkflow(db,org,data) {
  requireThat(typeof data.enabled === 'boolean','Status i pavlefshëm / Invalid status')
  const key = field(data.id,36)
  requireThat(run(db,'UPDATE workflow_rules SET enabled=? WHERE org=? AND id=?',+data.enabled,org,key).changes,
    'Rregulli mungon / Rule not found',404)
  return key
}
function applyWorkflows(db,org,job,event,now) {
  if (!workflowTriggers.includes(event)) return
  const rules = all(db,'SELECT * FROM workflow_rules WHERE org=? AND enabled=1 AND trigger=? AND (channel IS NULL OR channel=?)',
    org,event,job.channel)
  for (const rule of rules) {
    const task = id()
    const result = run(db,`INSERT INTO sales_tasks(org,id,job,workflow,title,due) VALUES(?,?,?,?,?,?)
      ON CONFLICT(org,job,workflow) DO NOTHING`,org,task,job.id,rule.id,rule.task_title,now+rule.delay_minutes*60000)
    if (result.changes) audit(db,org,'sandbox-workflow','task.create',task,now)
  }
}
export function completeTask(db,org,data) {
  const key = field(data.id,36)
  requireThat(run(db,'UPDATE sales_tasks SET completed=coalesce(completed,?) WHERE org=? AND id=?',Date.now(),org,key).changes,
    'Detyra mungon / Task not found',404)
  return key
}

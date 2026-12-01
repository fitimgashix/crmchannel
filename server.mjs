import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { open,get,all,run,tx,id,field,requireThat,digest,login,register,createBusiness,createContact,consent,validateRule,validateTemplate,campaignPlan,planDigest,approve,changeCampaign,audit,channels } from './core.mjs'
import { importContacts } from './imports.mjs'
import { verifyCallback,recordTransport,updateConversation,inbox,messages,reports,csvReport,createOffer,createDeal,moveDeal,createWorkflow,toggleWorkflow,completeTask } from './operations.mjs'

import { readTemplates,saveVersion,approveVersion,campaignTemplate } from './templates.mjs'
import { configuredAI,aiStatus,generateDrafts } from './ai.mjs'

const db = open()
const ai = configuredAI()
const assets = { '/':['index.html','text/html'], '/app.js':['app.js','text/javascript'], '/style.css':['style.css','text/css'] }
const lifetime = 8*60*60*1000
const secure = process.env.COOKIE_SECURE === '1' ? '; Secure' : ''
const cookie = (value, seconds) => 'session=' + value + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + seconds + secure
const authLimits = new Map()
function authRate(req) {
  const now = Date.now()
  for (const [key,entry] of authLimits) if (entry.until < now) authLimits.delete(key)
  const key = req.socket.remoteAddress
  const entry = authLimits.get(key) || { count:0,until:now+60000 }
  requireThat(++entry.count <= 15,'Provoni më vonë / Try again later',429)
  authLimits.set(key,entry)
}
async function body(req,authorize) {
  requireThat(req.headers['content-type']?.split(';')[0] === 'application/json','JSON required',415)
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    requireThat(size <= 1024*1024,'Payload too large',413)
    chunks.push(chunk)
  }
  const raw = Buffer.concat(chunks)
  authorize?.(raw)
  let data
  try { data = JSON.parse(raw.toString()) } catch { requireThat(false,'Invalid JSON') }
  requireThat(data && typeof data === 'object' && !Array.isArray(data),'Invalid JSON object')
  return data
}
function session(req) {
  const token = (req.headers.cookie || '').match(/(?:^|; )session=([a-f0-9]{64})(?:;|$)/)?.[1]
  if (!token) return {}
  const hash = digest(token)
  const user = get(db,'SELECT u.id,u.org,u.role,u.email,o.name FROM sessions s JOIN users u ON u.id=s.user_id JOIN organizations o ON o.id=u.org WHERE s.token=? AND s.expires>?',hash,Date.now())
  return {hash,user}
}
function signIn(res,user) {
  const token = randomBytes(32).toString('hex')
  run(db,'DELETE FROM sessions WHERE expires<=?',Date.now())
  run(db,'INSERT INTO sessions VALUES(?,?,?)',digest(token),user,Date.now()+lifetime)
  res.setHeader('Set-Cookie',cookie(token,lifetime/1000))
}
const lists = {
  businesses:'SELECT b.*,k.name category_name FROM businesses b LEFT JOIN categories k ON k.org=b.org AND k.id=b.category WHERE b.org=? ORDER BY b.name',
  contacts:'SELECT c.*,b.name business_name FROM contacts c JOIN businesses b ON b.org=c.org AND b.id=c.business WHERE c.org=? ORDER BY c.name',
  categories:'SELECT * FROM categories WHERE org=? ORDER BY name',
  segments:'SELECT * FROM segments WHERE org=? ORDER BY name',
  campaigns:'SELECT * FROM campaigns WHERE org=? ORDER BY due DESC',
  automation:'SELECT * FROM workflow_rules WHERE org=? ORDER BY name',
  tasks:`SELECT t.*,ct.name AS contact,c.name AS campaign FROM sales_tasks t JOIN jobs j ON j.org=t.org AND j.id=t.job
    JOIN contacts ct ON ct.org=j.org AND ct.id=j.contact JOIN campaigns c ON c.org=j.org AND c.id=j.campaign
    WHERE t.org=? ORDER BY t.completed IS NOT NULL,t.due LIMIT 250`,
  offers:'SELECT * FROM offers WHERE org=? ORDER BY starts DESC',
  sales:'SELECT d.*,b.name business_name,o.title offer_title FROM deals d JOIN businesses b ON b.org=d.org AND b.id=d.business LEFT JOIN offers o ON o.org=d.org AND o.id=d.offer WHERE d.org=? ORDER BY d.updated DESC',
  audit:'SELECT action,entity,at FROM audit_logs WHERE org=? ORDER BY seq DESC LIMIT 100'
}
const counts = {
  businesses:'SELECT count(*) count FROM businesses WHERE org=?',
  contacts:'SELECT count(*) count FROM contacts WHERE org=?',
  campaigns:'SELECT count(*) count FROM campaigns WHERE org=?',
  submitted:"SELECT count(*) count FROM jobs WHERE org=? AND status='SUBMITTED'"
}
async function route(req,res,path) {
  const method = req.method
  if (method === 'POST') requireThat(!['cross-site','same-site'].includes(req.headers['sec-fetch-site']),'Forbidden origin',403)
  if (method === 'POST' && ['/api/login','/api/register'].includes(path)) {
    authRate(req)
    const data = await body(req)
    signIn(res,path.endsWith('/register') ? register(db,data) : login(db,data))
    return {ok:true}
  }
  if (method === 'POST' && path === '/api/webhooks/simulator') {
    const secret = process.env.SIMULATOR_WEBHOOK_SECRET
    const org = process.env.SIMULATOR_WEBHOOK_ORG
    requireThat(secret && org,'Simulator callback is disabled',404)
    const data = await body(req,raw => requireThat(verifyCallback(secret,req.headers['x-lidhja-signature'],req.headers['x-lidhja-timestamp'],raw),'Invalid signature',401))
    requireThat(typeof data.ref === 'string','Event identifier required')
    return recordTransport(db,{org,id:'sandbox-webhook'},data)
  }
  const {user,hash} = session(req)
  requireThat(user,'Hyni për të vazhduar / Sign in to continue',401)
  const org = user.org
  const key = path.slice(5)
  if (method === 'GET') {
    if (key === 'me') return user
    if (key === 'templates') return readTemplates(db,org)
    if (key === 'ai/status') return aiStatus(db,org,ai)
    if (key === 'messages') return messages(db,org)
    if (key === 'inbox') return inbox(db,org)
    if (key === 'reports') return reports(db,org)
    if (key === 'reports.csv') {
      res.setHeader('Content-Type','text/csv; charset=utf-8')
      res.setHeader('Content-Disposition','attachment; filename="lidhja-campaigns.csv"')
      return csvReport(reports(db,org))
    }
    if (Object.hasOwn(lists,key)) return all(db,lists[key],org)
    if (key === 'dashboard') return {
      ...Object.fromEntries(Object.entries(counts).map(([key,sql]) => [key,get(db,sql,org).count])),
      spent:get(db,'SELECT coalesce(sum(spent),0) total FROM campaigns WHERE org=?',org).total,
      statuses:all(db,'SELECT status,count(*) total FROM jobs WHERE org=? GROUP BY status',org)
    }
    const preview = /^campaigns\/([a-f0-9-]+)\/preview$/.exec(key)
    if (preview) {
      const campaign = get(db,'SELECT * FROM campaigns WHERE org=? AND id=?',org,preview[1])
      requireThat(campaign,'Fushata mungon / Campaign not found',404)
      const plan = campaignPlan(db,org,campaign)
      return {revision:planDigest(plan),matched:plan.matched,eligible:plan.planned.length,estimated:plan.estimated,units:plan.planned.reduce((sum,item) => sum+item.units,0),example:plan.planned[0]?.body}
    }
  }
  if (method === 'POST') {
    const data = await body(req)
    if (key === 'logout') {
      run(db,'DELETE FROM sessions WHERE token=?',hash)
      res.setHeader('Set-Cookie',cookie('',0))
      return {ok:true}
    }
    requireThat(user.role === 'owner','Pa autorizim / Forbidden',403)
    if (key === 'ai/drafts') return generateDrafts(db,user,ai,data)
    if (key === 'templates' || key === 'templates/approve') return tx(db,()=>{
      const approved = key.endsWith('/approve')
      const result = approved ? approveVersion(db,user,data) : saveVersion(db,org,data)
      audit(db,org,user.id,approved?'template.approve':'template.version',result.id + ':' + result.version)
      return result
    })
    if (key === 'simulator/events') return recordTransport(db,user,{...data,ref:data.ref ?? id(),occurred:undefined})
    if (key === 'inbox/status') return updateConversation(db,user,data)
    if (key === 'imports/preview' || key === 'imports') return importContacts(db,user,data,key.endsWith('/preview'))
    const action = /^campaigns\/([a-f0-9-]+)\/(approve|cancel|pause|resume)$/.exec(key)
    if (action) {
      if (action[2] === 'approve') return approve(db,user,action[1],data.revision)
      changeCampaign(db,user,action[1],action[2])
      return {ok:true}
    }
    return tx(db,() => {
      let entity = id()
      if (key === 'businesses') entity = createBusiness(db,org,data)
      else if (key === 'contacts') entity = createContact(db,org,data)
      else if (key === 'consent') { consent(db,org,data); entity = data.contact }
      else if (key === 'categories') run(db,'INSERT INTO categories VALUES(?,?,?,?)',org,entity,field(data.name),field(data.parent,36,true))
      else if (key === 'segments') {
        validateRule(data.rules)
        run(db,'INSERT INTO segments VALUES(?,?,?,?)',org,entity,field(data.name),JSON.stringify(data.rules))
      } else if (key === 'offers') entity = createOffer(db,org,data)
      else if (key === 'sales') entity = createDeal(db,org,data)
      else if (key === 'automation') entity = createWorkflow(db,org,data)
      else if (key === 'automation/toggle') entity = toggleWorkflow(db,org,data)
      else if (key === 'tasks/complete') entity = completeTask(db,org,data)
      else if (key === 'sales/stage') entity = moveDeal(db,org,field(data.id,36),data.stage)
      else if (key === 'campaigns') {
        const due = Date.parse(data.due)
        const expires = Date.parse(data.expires)
        requireThat(channels.includes(data.channel) && Number.isFinite(due) && expires > Math.max(due,Date.now()) && Number.isSafeInteger(data.budget) && data.budget > 0 && data.budget <= 100000000,'Kontrolloni kanalin, datat dhe buxhetin / Check channel, dates and budget')
        const selectedTemplate = campaignTemplate(db,org,data)
        const template = selectedTemplate.body
        validateTemplate(template)
        const selectedOffer = field(data.offer,36,true)
        if (selectedOffer) {
          const offer = get(db,'SELECT starts,ends FROM offers WHERE org=? AND id=?',org,selectedOffer)
          requireThat(offer && due>=offer.starts && expires<=offer.ends,'Orari duhet të jetë brenda vlefshmërisë së ofertës / Schedule must fit the offer validity')
        }
        if (/{{\s*(offer_name|offer_price|discount|expiration_date|offer_link)\s*}}/.test(template)) {
          requireThat(selectedOffer,'Zgjidhni një ofertë / Select an offer')
        }
        run(db,"INSERT INTO campaigns(org,id,name,channel,segment,template,status,due,expires,budget) VALUES(?,?,?,?,?,?,'draft',?,?,?)",org,entity,field(data.name),data.channel,field(data.segment,36,true),template,due,expires,data.budget)
        if (selectedOffer) run(db,'INSERT INTO campaign_offers VALUES(?,?,?)',org,entity,selectedOffer)
        if (selectedTemplate.id) run(db,'INSERT INTO campaign_template_versions VALUES(?,?,?,?)',org,entity,selectedTemplate.id,selectedTemplate.version)
      } else requireThat(false,'Not found',404)
      audit(db,org,user.id,key + '.write',entity)
      return {id:entity}
    })
  }
  requireThat(false,'Not found',404)
}
const server = createServer(async (req,res) => {
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
  try {
    const path = new URL(req.url,'http://localhost').pathname
    if (req.method === 'GET' && Object.hasOwn(assets,path)) {
      const [file,mime] = assets[path]
      res.setHeader('Content-Type',mime + '; charset=utf-8')
      return res.end(readFileSync(new URL('./public/' + file,import.meta.url)))
    }
    res.setHeader('Content-Type','application/json; charset=utf-8')
    res.setHeader('Cache-Control','no-store')
    requireThat(path.startsWith('/api/'),'Not found',404)
    const result = await route(req,res,path)
    res.end(typeof result === 'string' ? result : JSON.stringify(result))
  } catch (error) {
    if (res.destroyed) return
    const constraint = /constraint failed/i.test(error.message)
    res.statusCode = error.status || (constraint ? 409 : 500)
    if (res.statusCode === 500) console.error(error.code ?? 'Unexpected server error')
    res.end(JSON.stringify({error:error.status ? error.message : constraint ? 'Konflikt i të dhënave / Data conflict' : 'Gabim i serverit / Server error',details:error.details}))
  }
})
server.requestTimeout = 20000
server.listen(Number(process.env.PORT || 3000),process.env.HOST || '127.0.0.1')

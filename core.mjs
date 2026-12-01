import { DatabaseSync } from 'node:sqlite'
import { randomUUID, randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const channels = ['whatsapp', 'viber', 'sms']
export const id = randomUUID
export const digest = value => createHash('sha256').update(value).digest('hex')
export function open(path = process.env.DB_PATH || './data/lidhja.sqlite') {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON')
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  return db
}
export const get = (db, sql, ...args) => db.prepare(sql).get(...args)
export const all = (db, sql, ...args) => db.prepare(sql).all(...args)
export const run = (db, sql, ...args) => db.prepare(sql).run(...args)
export function tx(db, work) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = work()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export function requireThat(condition, message, status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status })
}
export function field(value, max = 200, optional = false) {
  if (optional && (value == null || value === '')) return null
  requireThat(typeof value === 'string' && value.trim().length > 0 && value.length <= max, 'Fushë e pavlefshme / Invalid field')
  return value.trim()
}
const initialCategories = 'Gastronomi|Hoteleri|Kafiteri|Furra buke|Supermarkete|Tregti me pakicë|Ndërtim|Arkitekturë|Patundshmëri|Mobilieri|Dizajn interieri|Automjete|Autoservise|Autolarje|Pastrim|Mirëmbajtje|Elektricistë|Hidraulikë|Renovime|Sallone bukurie|Parukeri|Fitnes|Shëndetësi|Klinika dentare|Barnatore|Arsim|Teknologji|Marketing|Prodhim|Transport|Logjistikë|Bujqësi|Shërbime profesionale|Tregti me shumicë|Financa|Argëtim|Evente|Turizëm'.split('|')
export function register(db, data) {
  const name = field(data.name)
  const email = field(data.email).toLowerCase()
  requireThat(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Email i pavlefshëm / Invalid email')
  const password = data.password
  requireThat(typeof password === 'string' && password.length >= 12 && password.length <= 128, 'Fjalëkalimi duhet të ketë 12–128 karaktere / Password must have 12–128 characters')
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, 64).toString('hex')
  return tx(db, () => {
    requireThat(!get(db, 'SELECT id FROM users WHERE email=?', email), 'Email ekziston / Email already exists', 409)
    const org = id()
    const user = id()
    run(db, 'INSERT INTO organizations VALUES(?,?)', org, name)
    run(db, 'INSERT INTO users VALUES(?,?,?,?,?)', user, org, email, salt + ':' + hash, 'owner')
    for (const category of initialCategories) run(db, 'INSERT INTO categories VALUES(?,?,?,NULL)', org, id(), category)
    return user
  })
}
export function login(db, data) {
  const email = field(data.email).toLowerCase()
  const password = data.password
  requireThat(typeof password === 'string' && password.length <= 128, 'Kredenciale të pasakta / Invalid credentials', 401)
  const user = get(db, 'SELECT id,password FROM users WHERE email=?', email)
  const [salt, expected] = (user?.password ?? ('0'.repeat(32) + ':' + '0'.repeat(128))).split(':')
  const valid = timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(expected, 'hex'))
  requireThat(valid && user, 'Kredenciale të pasakta / Invalid credentials', 401)
  return user.id
}
export function audit(db, org, actor, action, entity, now = Date.now()) {
  run(db, 'INSERT INTO audit_logs(org,actor,action,entity,at) VALUES(?,?,?,?,?)', org, actor, action, entity, now)
}
export function createBusiness(db, org, data) {
  const key = id()
  requireThat(['XK','AL'].includes(data.country), 'Shtet i pavlefshëm / Invalid country')
  const extras = ['legal_name','registration','size','municipality','city','address','website','notes']
  run(db, 'INSERT INTO businesses VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)', org, key, field(data.name), ...extras.slice(0,3).map(k => field(data[k],200,true)), data.country, ...extras.slice(3).map(k => field(data[k],500,true)), field(data.category,36,true))
  return key
}
export function normalizePhone(value, country) {
  let phone = field(value, 40).replace(/[\s().-]/g, '').replace(/^00/, '+')
  if (phone.startsWith('0') && ['XK','AL'].includes(country)) phone = (country === 'XK' ? '+383' : '+355') + phone.slice(1)
  requireThat(/^\+[1-9]\d{7,14}$/.test(phone), 'Numër i pavlefshëm / Invalid phone format')
  return phone
}
export function createContact(db, org, data) {
  const key = id()
  const business = get(db, 'SELECT country FROM businesses WHERE org=? AND id=?', org, field(data.business,36))
  requireThat(business, 'Biznesi mungon / Business not found', 404)
  const language = data.language || 'sq'
  requireThat(['sq','en'].includes(language), 'Gjuhë e pavlefshme / Invalid language')
  run(db, 'INSERT INTO contacts VALUES(?,?,?,?,?,?,?,?,?)', org, key, data.business, field(data.name), field(data.position,200,true), field(data.email,200,true), normalizePhone(data.phone,business.country), language, field(data.source,500))
  return key
}
export function consent(db, org, data) {
  requireThat(typeof data.active === 'boolean' && (channels.includes(data.channel) || (data.channel === 'all' && !data.active)), 'Leje e pavlefshme / Invalid consent')
  run(db, 'INSERT INTO consent_events(org,contact,channel,active,evidence,at) VALUES(?,?,?,?,?,?)', org, field(data.contact,36), data.channel, +data.active, field(data.evidence,1000), Date.now())
}
export function eligible(db, org, contact, channel) {
  const events = db.prepare('SELECT channel,active,seq FROM consent_events WHERE org=? AND contact=? AND channel IN (?,?) ORDER BY seq DESC')
  const latest = events.get(org, contact, channel, 'all')
  return Boolean(latest?.active && latest.channel === channel)
}
export function validateRule(rule, depth = 0, count = { total: 0 }) {
  requireThat(rule && typeof rule === 'object' && depth < 8 && ++count.total <= 100, 'Filtër i pavlefshëm / Invalid audience rule')
  if (['and','or','not'].includes(rule.op)) {
    requireThat(Array.isArray(rule.rules) && rule.rules.length > 0 && (rule.op !== 'not' || rule.rules.length === 1), 'Grup i pavlefshëm / Invalid rule group')
    for (const item of rule.rules) validateRule(item, depth + 1, count)
  } else {
    requireThat(rule.op === 'eq' && ['country','city','category','language','size'].includes(rule.field), 'Kusht i pavlefshëm / Invalid condition')
    field(rule.value)
  }
}
export function matches(rule, row) {
  if (rule.op === 'and') return rule.rules.every(item => matches(item, row))
  if (rule.op === 'or') return rule.rules.some(item => matches(item, row))
  if (rule.op === 'not') return !matches(rule.rules[0], row)
  return row[rule.field]?.toLowerCase() === rule.value.toLowerCase()
}
const variable = /{{\s*([a-z_]+)\s*}}/g
const variables = ['business_name','contact_name','city','category','company_name','phone_number','offer_name','offer_price','discount','expiration_date','offer_link']
export function validateTemplate(template) {
  requireThat([...template.matchAll(variable)].every(match => variables.includes(match[1])) && !/[{}]/.test(template.replace(variable,'')), 'Variabël e pavlefshme / Invalid template variable')
}
export function render(template, row) {
  return template.replace(variable, (_, name) => String(row[name] ?? ''))
}
const gsm = new Set(Array.from('@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'))
const extended = new Set(Array.from('^{}\\[~]|€\f]'))
export function smsSegments(body) {
  const text = Array.from(body)
  const unicode = !text.every(c => gsm.has(c) || extended.has(c))
  const total = unicode ? body.length : text.reduce((sum,c) => sum + (extended.has(c) ? 2 : 1),0)
  if (total <= (unicode ? 70 : 160)) return 1
  const limit = unicode ? 67 : 153
  let segments = 1
  let size = 0
  for (const char of text) {
    const units = unicode ? char.length : extended.has(char) ? 2 : 1
    if (size + units > limit) { segments++; size = 0 }
    size += units
  }
  return segments
}
export function campaignPlan(db, org, campaign) {
  const rules = campaign.segment && JSON.parse(get(db,'SELECT rules FROM segments WHERE org=? AND id=?',org,campaign.segment).rules)
  const rows = all(db, `SELECT c.id,c.name contact_name,c.language,c.phone phone_number,b.name business_name,b.city,b.country,b.size,b.category,
    k.name category_name,o.name company_name FROM contacts c JOIN businesses b ON b.org=c.org AND b.id=c.business
    JOIN organizations o ON o.id=c.org LEFT JOIN categories k ON k.org=b.org AND k.id=b.category WHERE c.org=? ORDER BY c.id`, org)
  const offer = get(db,'SELECT o.* FROM campaign_offers co JOIN offers o ON o.org=co.org AND o.id=co.offer WHERE co.org=? AND co.campaign=?',org,campaign.id)
  const selected = rows.filter(row => !rules || matches(rules,row))
  const planned = selected.filter(row => eligible(db,org,row.id,campaign.channel)).map(row => {
    const locale = row.language === 'sq' ? 'sq-AL' : 'en-IE'
    const offerFields = offer && {
      offer_name:offer.title, offer_price:new Intl.NumberFormat(locale,{style:'currency',currency:'EUR'}).format(offer.price/100),
      discount:offer.original ? new Intl.NumberFormat(locale,{style:'percent',maximumFractionDigits:2}).format(1-offer.price/offer.original) : '',
      expiration_date:new Intl.DateTimeFormat(locale,{timeZone:'Europe/Tirane',dateStyle:'medium'}).format(offer.ends),
      offer_link:offer.url
    }
    const body = render(campaign.template,{...row,...offerFields,category:row.category_name})
    requireThat(body.trim(), 'Mesazh bosh / Empty rendered message')
    const units = campaign.channel === 'sms' ? smsSegments(body) : 1
    return { contact:row.id, body, units, cost:units * ({sms:5,viber:4,whatsapp:6}[campaign.channel]) }
  })
  return { matched:selected.length, planned, estimated:planned.reduce((sum,item) => sum + item.cost,0) }
}
export const planDigest = plan => digest(JSON.stringify(plan))
export function approve(db, user, campaignId, expected, now = Date.now()) {
  return tx(db, () => {
    const org = user.org
    requireThat(user.role === 'owner', 'Pa autorizim / Forbidden',403)
    const campaign = get(db,'SELECT * FROM campaigns WHERE org=? AND id=?',org,campaignId)
    requireThat(campaign?.status === 'draft' && campaign.expires > now, 'Fushata nuk mund të miratohet / Campaign cannot be approved',409)
    const plan = campaignPlan(db,org,campaign)
    requireThat(expected === planDigest(plan), 'Audienca ndryshoi. Hapni parashikimin përsëri / Audience changed. Preview again',409)
    requireThat(plan.planned.length && plan.estimated <= campaign.budget, 'Pa marrës të lejuar ose mbi buxhet / No eligible recipients or over budget',409)
    run(db,'INSERT INTO approvals VALUES(?,?,?,?,?)',org,campaignId,user.id,now,plan.estimated)
    for (const item of plan.planned) run(db,"INSERT INTO jobs VALUES(?,?,?,?,?,?,'QUEUED')",org,campaignId,item.contact,id(),item.body,item.cost)
    run(db,"UPDATE campaigns SET status='scheduled' WHERE org=? AND id=?",org,campaignId)
    audit(db,org,user.id,'campaign.approve',campaignId,now)
    return { eligible:plan.planned.length, estimated:plan.estimated }
  })
}
export function changeCampaign(db, user, campaign, action) {
  const transitions = { cancel: ['cancelled','draft','scheduled','running','paused'], pause:['paused','scheduled','running'], resume:['scheduled','paused'] }
  const [target,...from] = transitions[action]
  return tx(db, () => {
    const stored = get(db,'SELECT status FROM campaigns WHERE org=? AND id=?',user.org,campaign)
    requireThat(from.includes(stored?.status), 'Status i papërshtatshëm / Invalid transition',409)
    run(db,'UPDATE campaigns SET status=? WHERE org=? AND id=?',target,user.org,campaign)
    if (action === 'cancel') {
      run(db,"INSERT INTO message_events(job,status,at) SELECT id,'CANCELLED',? FROM jobs WHERE org=? AND campaign=? AND status='QUEUED'",Date.now(),user.org,campaign)
      run(db,"UPDATE jobs SET status='CANCELLED' WHERE org=? AND campaign=? AND status='QUEUED'",user.org,campaign)
    }
    audit(db,user.org,user.id,'campaign.' + action,campaign)
  })
}
export function tick(db, now = Date.now()) {
  return tx(db, () => {
    const job = get(db,`SELECT j.*,c.channel,c.expires,c.spent,c.budget FROM jobs j JOIN campaigns c ON c.org=j.org AND c.id=j.campaign
      JOIN approvals a ON a.org=j.org AND a.campaign=j.campaign WHERE j.status='QUEUED'
      AND ((c.status IN ('scheduled','running') AND c.due<=?) OR (c.status='paused' AND c.expires<=?))
      ORDER BY c.due,j.id LIMIT 1`,now,now)
    if (!job) return false
    let status = 'SUBMITTED'
    if (job.expires <= now) status = 'EXPIRED'
    else if (!eligible(db,job.org,job.contact,job.channel)) status = 'SUPPRESSED'
    else if (job.spent + job.cost > job.budget) status = 'FAILED'
    if (status === 'SUBMITTED') run(db,'UPDATE campaigns SET spent=spent+? WHERE org=? AND id=?',job.cost,job.org,job.campaign)
    run(db,'UPDATE jobs SET status=? WHERE id=?',status,job.id)
    run(db,'INSERT INTO message_events(job,status,at) VALUES(?,?,?)',job.id,status,now)
    const remaining = get(db,"SELECT 1 FROM jobs WHERE org=? AND campaign=? AND status='QUEUED' LIMIT 1",job.org,job.campaign)
    run(db,'UPDATE campaigns SET status=? WHERE org=? AND id=?',remaining ? (job.expires <= now ? get(db,'SELECT status FROM campaigns WHERE org=? AND id=?',job.org,job.campaign).status : 'running') : 'completed',job.org,job.campaign)
    audit(db,job.org,'sandbox-worker','message.' + status.toLowerCase(),job.id,now)
    return true
  })
}

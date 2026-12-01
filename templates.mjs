import { all, get, run, id, field, requireThat, validateTemplate, channels } from './core.mjs'

export const languages = ['sq','en']

export function readTemplates(db,org) {
  return all(db,`SELECT t.*,v.version,v.body,v.created,v.approved FROM message_templates t
    JOIN template_versions v ON v.org=t.org AND v.template=t.id
    WHERE t.org=? ORDER BY t.name,t.id,v.version DESC`,org)
}

// Mutations share the calling route's audit transaction.
export function saveVersion(db,org,data) {
  const body = field(data.body,1600)
  validateTemplate(body)
  const existing = field(data.template,36,true)
  const key = existing || id()
  if (!existing) {
    requireThat(channels.includes(data.channel) && languages.includes(data.language),'Kanal ose gjuhë e pavlefshme / Invalid channel or language')
    run(db,'INSERT INTO message_templates VALUES(?,?,?,?,?)',org,key,field(data.name),data.channel,data.language)
  } else {
    requireThat(get(db,'SELECT 1 FROM message_templates WHERE org=? AND id=?',org,key),'Shablloni mungon / Template not found',404)
  }
  const version = get(db,'SELECT coalesce(max(version),0)+1 n FROM template_versions WHERE org=? AND template=?',org,key).n
  run(db,'INSERT INTO template_versions(org,template,version,body,created) VALUES(?,?,?,?,?)',org,key,version,body,Date.now())
  return {id:key,version}
}

export function approveVersion(db,user,data) {
  const key = field(data.template,36)
  requireThat(Number.isSafeInteger(data.version) && data.version > 0,'Version i pavlefshëm / Invalid version')
  const result = run(db,`UPDATE template_versions SET approved=?,approved_by=? WHERE org=? AND template=? AND version=? AND approved IS NULL`,
    Date.now(),user.id,user.org,key,data.version)
  requireThat(result.changes,'Versioni mungon ose është miratuar / Version missing or already approved',409)
  return {id:key,version:data.version}
}

export function campaignTemplate(db,org,data) {
  const key = field(data.template_id,36,true)
  if (!key) return {body:field(data.template,1600)}
  requireThat(Number.isSafeInteger(data.template_version) && data.template_version>0,'Version i pavlefshëm / Invalid version')
  const row = get(db,`SELECT v.body,v.version,t.channel,t.language FROM template_versions v
    JOIN message_templates t ON t.org=v.org AND t.id=v.template
    WHERE v.org=? AND v.template=? AND v.version=? AND v.approved IS NOT NULL`,org,key,data.template_version)
  requireThat(row?.channel === data.channel,'Zgjidhni një version të miratuar për kanalin / Select an approved version for this channel')
  return {id:key,...row}
}

import { createContact, requireThat, tx, audit } from './core.mjs'

function parse(text) {
  const rows = []
  let row = []
  let value = ''
  let mode = 'start'
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (mode === 'quoted') {
      if (char !== '"') value += char
      else if (text[i+1] === '"') { value += '"'; i++ }
      else mode = 'closed'
    } else if (char === ',' || char === '\r' || char === '\n') {
      row.push(value)
      value = ''
      mode = 'start'
      if (char !== ',') {
        if (row.some(Boolean)) rows.push(row)
        row = []
        if (char === '\r' && text[i+1] === '\n') i++
      }
    } else if (char === '"' && mode === 'start') mode = 'quoted'
    else {
      requireThat(mode !== 'closed' && char !== '"','CSV i pavlefshëm / Invalid CSV')
      value += char
      mode = 'plain'
    }
  }
  requireThat(mode !== 'quoted','CSV i pavlefshëm / Invalid CSV')
  row.push(value)
  if (row.some(Boolean)) rows.push(row)
  return rows
}
export function importContacts(db,user,data,preview) {
  requireThat(typeof data.csv === 'string' && data.csv.length <= 400000,'CSV i pavlefshëm / Invalid CSV')
  const [header,...rows] = parse(data.csv.replace(/^\uFEFF/,''))
  requireThat(header && rows.length > 0 && rows.length <= 5000,'Lejohen 1–5000 rreshta / Expected 1–5,000 rows')
  const columns = header.map(cell => cell.trim().toLowerCase())
  const fields = ['name','phone','email','position','language']
  const indices = Object.fromEntries(fields.map(key => [key,columns.indexOf((data.mapping?.[key] || key).toLowerCase())]))
  requireThat(indices.name >= 0 && indices.phone >= 0,'CSV kërkon name dhe phone / CSV requires name and phone')
  return tx(db,() => {
    if (preview) db.exec('SAVEPOINT preview')
    const errors = []
    let accepted = 0
    for (const [i,row] of rows.entries()) {
      try {
        requireThat(row.length === columns.length,'Numër i pasaktë kolonash / Wrong column count')
        const fields = Object.fromEntries(Object.entries(indices).map(([key,index]) => [key,row[index]]))
        createContact(db,user.org,{...fields,business:data.business,source:data.source})
        accepted++
      } catch (error) {
        if (!error.status && !/UNIQUE constraint failed/.test(error.message)) throw error
        errors.push({row:i+2,message:error.status ? error.message : 'Numër i përsëritur / Duplicate phone'})
      }
    }
    if (preview) db.exec('ROLLBACK TO preview; RELEASE preview')
    else if (errors.length) throw Object.assign(new Error('Korrigjoni gabimet para importit / Fix errors before importing'),{status:422,details:errors})
    else audit(db,user.org,user.id,'contacts.import',data.business)
    return { accepted, errors, preview }
  })
}

const app = document.querySelector('#app')
let language = localStorage.getItem('language') || 'sq'
let user
let page = 'dashboard'
let signingUp = false
let generation = 0
const t = (sq,en) => language === 'sq' ? sq : en
const nav = [
  ['dashboard','◈','Paneli','Dashboard'],['businesses','▦','Bizneset','Businesses'],['contacts','♙','Kontaktet','Contacts'],
  ['categories','⊞','Kategoritë','Categories'],['segments','◉','Segmentet','Segments'],['campaigns','➤','Fushatat','Campaigns'],
  ['templates','≡','Shabllonet','Templates'],['messages','▤','Mesazhet','Messages'],['inbox','▣','Inbox','Inbox'],['offers','◇','Ofertat','Offers'],['sales','↗','Shitjet','Sales'],
  ['automation','⤨','Automatizimet','Automation'],['reports','▥','Raportet','Reports'],['integrations','⊕','Integrimet','Integrations'],
  ['billing','€','Faturimi','Billing'],['users','♟','Përdoruesit','Users'],['settings','⚙','Cilësimet','Settings']
]
const el = (tag,attrs={},...items) => {
  const node = document.createElement(tag)
  for (const [key,value] of Object.entries(attrs)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2),value)
    else if (value !== undefined) node.setAttribute(key,value)
  }
  node.append(...items.flat().filter(item => item != null))
  return node
}
const button = (text,onclick,secondary=false) => el('button',{type:'button',class:'button' + (secondary?' secondary':''),onclick},text)
const panel = (title,...items) => el('section',{class:'card'},el('h2',{},title),...items)
const p = (text) => el('p',{class:'muted'},text)
const badge = () => el('span',{class:'badge'},t('Sandbox · Simulim','Sandbox · Simulation'))
const brand = () => el('div',{class:'brand'},el('span',{class:'logo','aria-hidden':'true'},'◈'),'Lidhja')
const money = cents => new Intl.NumberFormat(language==='sq'?'sq-AL':'en-IE',{style:'currency',currency:'EUR'}).format(cents/100)
const date = ms => new Date(ms).toLocaleString(language==='sq'?'sq-AL':'en-IE')
const statusLabel = value => ({draft:t('Draft','Draft'),scheduled:t('Planifikuar','Scheduled'),running:t('Në ekzekutim','Running'),paused:t('Pezulluar','Paused'),completed:t('Përfunduar','Completed'),cancelled:t('Anuluar','Cancelled'),QUEUED:t('Në radhë','Queued'),SUBMITTED:t('Dorëzuar te simuluesi','Submitted to simulator'),SUPPRESSED:t('Bllokuar nga leja','Suppressed'),EXPIRED:t('Skaduar','Expired'),CANCELLED:t('Anuluar','Cancelled'),FAILED:t('Dështuar','Failed')}[value] || value)
const deliveryLabels = {
  DELIVERED:['Mbërritur','Delivered'],READ:['Lexuar','Read'],UNDELIVERED:['Nuk mbërriti','Undelivered'],
  DELIVERY_UNKNOWN:['Dërgesë e pakonfirmuar','Delivery unknown'],REPLY:['Përgjigje','Reply']
}
const intentLabels = {
  REPLIED:['U përgjigj','Replied'],INTERESTED:['I interesuar','Interested'],
  NOT_INTERESTED:['Pa interes','Not interested'],FOLLOW_UP_REQUIRED:['Për ndjekje','Follow-up required'],
  CONVERTED:['Konvertuar','Converted'],OPTED_OUT:['Çregjistruar','Opted out']
}
const stageLabels = {
  potential:['Potencial','Potential'],eligible:['Me leje','Eligible'],scheduled:['Planifikuar','Scheduled'],
  sent:['Dërguar','Sent'],replied:['Përgjigjur','Replied'],interested:['Interesuar','Interested'],
  meeting:['Takim','Meeting'],quotation:['Preventiv','Quotation'],negotiation:['Negocim','Negotiation'],
  converted:['Konvertuar','Converted'],lost:['Humbur','Lost'],blocked:['Mos kontakto','Do not contact']
}
const options = labels => Object.entries(labels).map(([key,label])=>[key,t(...label)])
const eventLabel = status => deliveryLabels[status] ? t(...deliveryLabels[status]) : statusLabel(status)
const api = async (path,data) => {
  const reply = await fetch('/api/' + path,data === undefined ? {} : {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
  const result = await reply.json()
  if (!reply.ok) throw Object.assign(new Error(result.error),result)
  return result
}
function input(name,label,options={}) {
  const attrs = {name,...options}
  const node = options.type === 'textarea' ? el('textarea',attrs) : el('input',attrs)
  return el('label',{class:options.type === 'textarea' ? 'wide' : undefined},label,node)
}
const choice = (name,label,items) => el('label',{},label,el('select',{name,'aria-label':label,required:''},items.map(([id,label])=>el('option',{value:id},label))))
const channels = [['whatsapp','WhatsApp'],['viber','Viber'],['sms','SMS']]
const fromRows = rows => rows.map(row=>[row.id,row.name])
const emptyOption = (label,rows) => [['',label],...fromRows(rows)]
function optionalChoice(name,label,items) {
  const field = choice(name,label,items)
  field.querySelector('select').required=false
  return field
}
function feedback() {
  return el('div',{class:'notice wide',role:'status','aria-live':'polite'})
}
function report(node,error) {
  node.classList.add('error')
  node.textContent = [error.message,...(error.details || []).map(row=>row.row + ' · ' + row.message)].join('\n')
}
function form(title,fields,submit,action) {
  const notice = feedback()
  const save = el('button',{class:'button',type:'submit'},submit)
  const form = el('form',{class:'form',onsubmit:async event=>{
    event.preventDefault()
    save.disabled = true
    notice.classList.remove('error')
    notice.textContent = ''
    try {
      const result = await action(Object.fromEntries(new FormData(form)))
      if (result) notice.textContent = result
      else await render()
    } catch(error) { report(notice,error) }
    finally { save.disabled = false }
  }},fields,el('div',{class:'wide'},save),notice)
  return panel(title,form)
}
function table(headers,rows) {
  if (!rows.length) return p(t('Ende nuk ka të dhëna.','No records yet.'))
  return el('div',{class:'table-wrap',tabindex:'0',role:'region','aria-label':t('Tabela e të dhënave','Data table')},el('table',{},el('thead',{},el('tr',{},headers.map(h=>el('th',{scope:'col'},h)))),el('tbody',{},rows.map(row=>el('tr',{},row.map(value=>el('td',{},value ?? '—')))))))
}
function toggles() {
  return [
    button(t('English','Shqip'),()=>{language=t('en','sq');localStorage.setItem('language',language);render()},true),
    button(t('Ndriçimi','Theme'),()=>{const root=document.documentElement;root.dataset.theme=root.dataset.theme==='dark'?'light':'dark';localStorage.setItem('theme',root.dataset.theme)},true)
  ]
}
function hero(title,description) {
  return el('section',{class:'hero'},el('div',{},el('div',{class:'eyebrow'},'Lidhja CRM'),el('h1',{},title),el('p',{},description)),
    el('div',{class:'hero-art','aria-hidden':'true'},'◈  ◇  ◈'))
}
function auth() {
  app.replaceChildren(el('main',{id:'main',class:'auth'},hero(t('Marrëdhënie që rriten','Build stronger business relationships'),t('Menaxhoni bizneset, kontaktet dhe fushatat nga një vend.','Manage businesses, contacts and campaigns in one place.')),
    el('div',{class:'actions'},badge(),...toggles()),
    form(signingUp?t('Regjistro organizatën','Register your organization'):t('Hyni në llogari','Sign in'),[
      ...(signingUp?[input('name',t('Emri i organizatës','Organization name'),{required:'',autocomplete:'organization'})]:[]),
      input('email','Email',{type:'email',required:'',autocomplete:'email'}),input('password',t('Fjalëkalimi','Password'),{type:'password',required:'',minlength:signingUp?12:undefined,autocomplete:signingUp?'new-password':'current-password'})
    ],signingUp?t('Krijo llogari','Create account'):t('Hyr','Sign in'),async data=>{await api(signingUp?'register':'login',data);user=await api('me')}),
    el('p',{},button(signingUp?t('Kam llogari','I have an account'):t('Regjistro organizatën','Register organization'),()=>{signingUp=!signingUp;auth()},true))))
}
async function render() {
  const renderId = ++generation
  document.documentElement.lang=language
  if (!user) return auth()
  const current = page
  const entry = nav.find(item=>item[0]===current)
  const title = t(entry[2],entry[3])
  const main = el('main',{id:'main',class:'content',tabindex:'-1'},p(t('Duke ngarkuar…','Loading…')))
  app.replaceChildren(el('div',{class:'layout'},el('aside',{class:'sidebar'},brand(),el('div',{class:'workspace'},user.name),
    el('nav',{class:'nav','aria-label':t('Navigimi kryesor','Main navigation')},nav.map(([key,icon,sq,en])=>el('button',{type:'button','aria-current':key===current?'page':undefined,onclick:()=>{page=key;render()}},el('span',{class:'nav-icon','aria-hidden':'true'},icon),t(sq,en))))),
    el('div',{},el('header',{class:'topbar'},el('strong',{},title),el('div',{class:'top-actions'},badge(),...toggles(),button(t('Dil','Sign out'),async()=>{try{await api('logout',{});user=null;page='dashboard';render()}catch(error){const notice=feedback();main.prepend(notice);report(notice,error)}},true))),main)))
  try {
    const content = await views[current]?.()
    if (renderId!==generation) return
    main.replaceChildren(...(current==='dashboard'?[]:[el('h1',{},title)]),...(content||[panel(t('Në zhvillim','In development'),p(t('Ky modul ende nuk është aktiv.','This module is currently unavailable.')))]))
  } catch(error) { if (renderId===generation) report(main,error) }
}
const views = {
  async dashboard() {
    const d = await api('dashboard')
    const metrics = [[t('Biznese','Businesses'),d.businesses],[t('Kontakte','Contacts'),d.contacts],[t('Fushata','Campaigns'),d.campaigns],[t('Dorëzime te simuluesi','Simulator submissions'),d.submitted]]
    return [hero(t('Paneli i punës','Workspace overview'),t('CRM, audienca dhe fushata për organizatën tuaj.','CRM, audiences, and campaigns for your organization.')),
      el('div',{class:'grid'},metrics.map(([name,value])=>el('section',{class:'card'},el('div',{class:'muted'},name),el('div',{class:'metric'},String(value))))),
      el('div',{class:'split'},panel(t('Gjendja e mesazheve','Message status'),d.statuses.length?d.statuses.map(x=>el('div',{class:'status-row'},statusLabel(x.status),String(x.total))):p(t('Ende nuk ka mesazhe në radhë.','No messages have been queued yet.')),button(t('Përditëso','Refresh'),render,true)),
        panel(t('Shpenzime të simuluara','Simulated spend'),el('div',{class:'metric'},money(d.spent)),p(t('Tarifat janë për testim.','Rates are for testing.')),button(t('Hap fushatat','Open campaigns'),()=>{page='campaigns';render()})))]
  },
  async businesses() {
    const [rows,categories]=await Promise.all([api('businesses'),api('categories')])
    return [el('div',{class:'stack'},panel(t('Lista e bizneseve','Business directory'),table([t('Biznesi','Business'),t('Shteti','Country'),t('Qyteti','City'),t('Kategoria','Category')],rows.map(x=>[x.name,x.country,x.city,x.category_name]))),
      form(t('Shto biznes','Add business'),[
        input('name',t('Emri i biznesit','Business name'),{required:''}),choice('country',t('Shteti','Country'),[['XK',t('Kosovë','Kosovo')],['AL',t('Shqipëri','Albania')]]),
        input('city',t('Qyteti','City')),optionalChoice('category',t('Kategoria','Category'),emptyOption('—',categories)),
        input('legal_name',t('Emri ligjor','Legal name')),input('registration',t('Numri i regjistrimit','Registration number')),input('size',t('Madhësia','Size')),
        input('municipality',t('Komuna','Municipality')),input('address',t('Adresa','Address')),input('website',t('Faqja e internetit','Website'),{type:'url'}),input('notes',t('Shënime','Notes'),{type:'textarea'})
      ],t('Ruaj biznesin','Save business'),async data=>{await api('businesses',data)}))]
  },
  async categories() {
    const rows=await api('categories')
    return [el('div',{class:'stack'},form(t('Shto kategori','Add category'),[input('name',t('Emri','Name'),{required:''}),optionalChoice('parent',t('Kategoria mëmë','Parent category'),emptyOption('—',rows))],t('Ruaj kategorinë','Save category'),async data=>{await api('categories',data)}),
      panel(t('Kategoritë e organizatës','Organization categories'),table([t('Emri','Name'),t('Kategoria mëmë','Parent category')],rows.map(x=>[x.name,rows.find(row=>row.id===x.parent)?.name]))))]
  },
  async contacts() {
    const [rows,businesses]=await Promise.all([api('contacts'),api('businesses')])
    const business = ()=>choice('business',t('Biznesi','Business'),[['',t('Zgjidh biznesin','Select business')],...fromRows(businesses)])
    const source = ()=>input('source',t('Burimi i kontaktit','Contact source'),{required:''})
    const csv = ()=>input('csv',t('CSV me kolonat name, phone, email, position, language','CSV with columns name, phone, email, position, language'),{type:'textarea',required:''})
    const importForm = form(t('Importo CSV','Import CSV'),[business(),source(),csv(),input('nameColumn',t('Kolona e emrit (opsionale)','Name column (optional)')),input('phoneColumn',t('Kolona e telefonit (opsionale)','Phone column (optional)')),choice('mode',t('Veprimi','Action'),[['preview',t('Parashiko importin','Preview import')],['commit',t('Importo rreshtat','Import rows')]])],t('Vazhdo','Continue'),async data=>{
      const result=await api(data.mode==='preview'?'imports/preview':'imports',{...data,mapping:{name:data.nameColumn,phone:data.phoneColumn}})
      if (data.mode==='commit') return
      return [t('Rreshta të vlefshëm','Valid rows') + ' · ' + result.accepted,...result.errors.map(x=>x.row+' · '+x.message)].join('\n')
    })
    return [el('div',{class:'stack'},panel(t('Kontaktet e organizatës','Organization contacts'),table([t('Emri','Name'),t('Biznesi','Business'),t('Telefoni','Phone'),t('Burimi','Source')],rows.map(x=>[x.name,x.business_name,x.phone,x.source]))),
      form(t('Shto kontakt','Add contact'),[business(),input('name',t('Emri','Name'),{required:''}),input('phone',t('Telefoni','Phone'),{type:'tel',required:''}),input('position',t('Pozicioni','Position')),input('email','Email',{type:'email'}),choice('language',t('Gjuha','Language'),[['sq','Shqip'],['en','English']]),source()],t('Ruaj kontaktin','Save contact'),async data=>{await api('contacts',data)}),
      form(t('Regjistro lejen ose çregjistrimin','Record consent or opt-out'),[
        choice('contact',t('Kontakti','Contact'),[['',t('Zgjidh kontaktin','Select contact')],...rows.map(x=>[x.id,x.name+' · '+x.business_name])]),choice('channel',t('Kanali','Channel'),[...channels,['all',t('Të gjitha kanalet','All channels')]]),
        choice('active',t('Leja për marketing','Marketing consent'),[['false',t('Revokuar','Revoked')],['true',t('Dhënë','Granted')]]),input('evidence',t('Burimi dhe dëshmia e lejes','Consent source and evidence'),{required:''})
      ],t('Regjistro','Record'),async data=>{await api('consent',{...data,active:data.active==='true'})}),
      importForm)]
  },
  async segments() {
    const [rows,categories]=await Promise.all([api('segments'),api('categories')])
    return [el('div',{class:'stack'},form(t('Krijo segment dinamik','Create dynamic segment'),[input('name',t('Emri','Name'),{required:''}),
      optionalChoice('country',t('Shteti','Country'),[['','—'],['XK',t('Kosovë','Kosovo')],['AL',t('Shqipëri','Albania')]]),input('city',t('Qyteti','City')),optionalChoice('category',t('Kategoria','Category'),emptyOption('—',categories)),optionalChoice('language',t('Gjuha','Language'),[['','—'],['sq','Shqip'],['en','English']]),
      choice('match',t('Përputhja','Match'),[['and',t('Të gjitha kushtet','All conditions')],['or',t('Çdo kusht','Any condition')]])
    ],t('Ruaj segmentin','Save segment'),async data=>{
      const rules=['country','city','category','language'].filter(field=>data[field]).map(field=>({op:'eq',field,value:data[field]}))
      await api('segments',{name:data.name,rules:{op:data.match,rules}})
    }),panel(t('Segmentet e ruajtura','Saved segments'),table([t('Emri','Name'),t('Kushtet','Conditions')],rows.map(x=>[x.name,JSON.parse(x.rules).rules?.length.toString()||'1']))))]
  },
  async campaigns() {
    const [rows,segments,offers,versions]=await Promise.all([api('campaigns'),api('segments'),api('offers'),api('templates')])
    const notice=feedback()
    const details=panel(t('Parashikimi','Preview'),notice)
    details.hidden=true
    function controls(campaign) {
      const preview = async () => {
        details.hidden=false
        notice.classList.remove('error')
        notice.replaceChildren(t('Duke ngarkuar…','Loading…'))
        try {
          const result=await api('campaigns/'+campaign.id+'/preview')
          notice.replaceChildren(el('strong',{},campaign.name),el('p',{},t('Përputhen','Matched')+' · '+result.matched+' | '+t('Me leje','Eligible')+' · '+result.eligible+' | '+t('Njësi','Units')+' · '+result.units+' | '+money(result.estimated)),result.example || '')
          if (result.eligible && result.estimated<=campaign.budget) notice.append(el('div',{class:'actions'},button(t('Mirato simulimin','Approve simulation'),async event=>{
            event.currentTarget.disabled=true
            try {await api('campaigns/'+campaign.id+'/approve',{revision:result.revision});await render()} catch(error){report(notice,error)}
          })))
        } catch(error){report(notice,error)}
      }
      const actions = [['pause',t('Pezullo','Pause'),['running','scheduled']],['resume',t('Rifillo','Resume'),['paused']],['cancel',t('Anulo','Cancel'),['draft','running','scheduled','paused']]]
      return el('div',{class:'actions'},campaign.status==='draft'?button(t('Parashiko','Preview'),preview,true):null,actions.filter(([, , states])=>states.includes(campaign.status)).map(([action,label])=>button(label,async event=>{
        const control=event.currentTarget
        control.disabled=true
        try {await api('campaigns/'+campaign.id+'/'+action,{});await render()}catch(error){details.hidden=false;report(notice,error)}
        finally {control.disabled=false}
      },true)))
    }
    const approved=versions.filter(x=>x.approved!==null)
    const draft=form(t('Krijo draft','Create draft'),[
      input('name',t('Emri','Name'),{required:''}),choice('channel',t('Kanali','Channel'),channels),optionalChoice('segment',t('Segmenti','Segment'),emptyOption(t('Të gjithë me leje','All eligible contacts'),segments)),
      optionalChoice('offer',t('Oferta','Offer'),[['','—'],...offers.map(x=>[x.id,x.title])]),
      optionalChoice('approved',t('Version i miratuar','Approved version'),[['',t('Shkruaj tekstin','Write custom text')],...approved.map(x=>[x.id+':'+x.version,x.name+' v'+x.version+' · '+x.channel+' · '+x.language])]),
      input('due',t('Dërgimi nga','Send from'),{type:'datetime-local',required:''}),input('expires',t('Skadimi','Expires'),{type:'datetime-local',required:''}),input('budget',t('Buxheti në EUR','Budget in EUR'),{type:'number',step:'0.01',min:'0.01',required:''}),
      input('template',t('Mesazhi · p.sh. Përshëndetje {{business_name}}','Message · e.g. Hello {{business_name}}'),{type:'textarea',maxlength:'1600',required:''})
    ],t('Ruaj draftin','Save draft'),async data=>{
      const [template_id,version]=data.approved.split(':')
      await api('campaigns',{...data,template_id,template_version:version?Number(version):null,budget:Math.round(Number(data.budget)*100),
        due:new Date(data.due).toISOString(),expires:new Date(data.expires).toISOString()})
    })
    const picker=draft.querySelector('select[name=approved]')
    const channel=draft.querySelector('select[name=channel]')
    const copy=draft.querySelector('textarea[name=template]')
    let custom=copy.value
    picker.addEventListener('change',()=>{
      const selected=approved.find(x=>x.id+':'+x.version===picker.value)
      if (!copy.readOnly) custom=copy.value
      copy.readOnly=Boolean(selected)
      copy.required=!selected
      copy.value=selected ? selected.body : custom
      if (selected) channel.value=selected.channel
    })
    channel.addEventListener('change',()=>{
      if (picker.value && !approved.some(x=>x.id+':'+x.version===picker.value && x.channel===channel.value)) {
        picker.value=''
        picker.dispatchEvent(new Event('change'))
      }
    })
    return [el('div',{class:'stack'},panel(t('Fushatat e organizatës','Organization campaigns'),table([t('Emri','Name'),t('Statusi','Status'),t('Fillimi','Start'),t('Kosto / buxhet','Cost / budget'),t('Veprimet','Actions')],rows.map(x=>[x.name+' · '+x.channel,statusLabel(x.status),date(x.due),money(x.spent)+' / '+money(x.budget),controls(x)])),button(t('Përditëso','Refresh'),render,true)),details,draft)]
  },
  async templates() {
    const [versions,usage,offers,categories]=await Promise.all([api('templates'),api('ai/status'),api('offers'),api('categories')])
    const locales=[['sq','Shqip'],['en','English']]
    const notice=feedback()
    const latest=[...new Map(versions.map(x=>[x.id,x.name+' · '+x.channel+' · '+x.language])).entries()]
    const create=form(t('Krijo shabllon','Create template'),[
      input('name',t('Emri i shabllonit','Template name'),{required:''}),choice('channel',t('Kanali','Channel'),channels),
      choice('language',t('Gjuha','Language'),locales),input('body',t('Teksti i shabllonit','Template text'),{type:'textarea',maxlength:'1600',required:''})
    ],t('Ruaj draftin','Save template draft'),async data=>{await api('templates',data)})
    const revise=latest.length ? form(t('Shto version','Add version'),[
      choice('template',t('Shablloni','Template'),latest),
      input('body',t('Teksti i versionit të ri','New version text'),{type:'textarea',maxlength:'1600',required:''})
    ],t('Ruaj versionin','Save version'),async data=>{await api('templates',data)}) : null
    const drafts=el('div',{class:'stack','aria-live':'polite'})
    const generator=usage.enabled && offers.length && categories.length ? form(t('Gjenero dy drafte AI','Generate two AI drafts'),[
      choice('offer',t('Oferta','Offer'),offers.map(x=>[x.id,x.title])),choice('category',t('Kategoria','Category'),fromRows(categories)),
      choice('channel',t('Kanali','Channel'),channels),choice('language',t('Gjuha','Language'),locales),
      choice('tone',t('Toni','Tone'),[['formal',t('Formal','Formal')],['friendly',t('Miqësor','Friendly')],['concise',t('I shkurtër','Concise')]])
    ],t('Gjenero draftet','Generate drafts'),async data=>{
      const result=await api('ai/drafts',data)
      drafts.replaceChildren(...result.variants.map((body,index)=>panel(t('Drafti','Draft')+' '+(index+1),p(body),
        button(t('Kopjo në shabllon të ri','Copy to new template'),()=>{
          create.querySelector('select[name=channel]').value=data.channel
          create.querySelector('select[name=language]').value=data.language
          create.querySelector('textarea').value=body
          create.querySelector('input[name=name]').focus()
        },true))))
      return result.cached ? t('U përdorën draftet e ruajtura.','Reused saved drafts.') : t('Kontrolloni faktet përpara miratimit.','Review the facts before approval.')
    }) : null
    const approve = item => button(t('Mirato versionin','Approve version'),async event=>{
      const control=event.currentTarget
      control.disabled=true
      try {await api('templates/approve',{template:item.id,version:item.version});await render()}
      catch(error){report(notice,error)} finally {control.disabled=false}
    },true)
    return [el('div',{class:'stack'},
      panel(t('Versionet e shablloneve','Template versions'),
        p(t('Versionet e miratuara këtu përdoren në fushata të simuluara.','Versions approved here can be used in simulated campaigns.')),
        table([t('Shablloni','Template'),t('Versioni','Version'),t('Kanali','Channel'),t('Teksti','Text'),t('Statusi','Status')],
          versions.map(x=>[x.name,String(x.version),x.channel+' · '+x.language,x.body,x.approved!==null?t('Miratuar','Approved'):approve(x)])),notice),
      panel(t('Përdorimi i AI','AI usage'),usage.enabled ? p(usage.month+' · '+t('Tokenë të llogaritur','Metered tokens')+' '+usage.used+' / '+usage.limit) :
        p(t('Gjenerimi me AI nuk është aktiv për këtë organizatë.','AI generation is disabled for this organization.'))),
      generator,drafts,create,revise)]
  },
  async messages() {
    const rows=await api('messages')
    const submitted=rows.filter(row=>row.submission_status==='SUBMITTED')
    return [el('div',{class:'stack'},
      panel(t('Mesazhet e simuluara','Simulated messages'),table([t('Kontakti','Contact'),t('Fushata','Campaign'),t('Statusi','Status'),t('Mesazhi','Message'),t('Dorëzuar te simuluesi më','Submitted to simulator at')],rows.map(x=>[x.contact,x.campaign,eventLabel(x.status),x.body,x.at?date(x.at):'—'])),button(t('Përditëso','Refresh'),render,true)),
      ...(submitted.length ? [form(t('Shto ngjarje simulimi','Record a simulator event'),[
        choice('job',t('Mesazhi','Message'),submitted.map(x=>[x.id,x.contact+' · '+x.campaign])),
        choice('kind',t('Ngjarja','Event'),options(deliveryLabels)),
        input('body',t('Teksti për ngjarjen Përgjigje','Text for Reply events'),{type:'textarea',maxlength:'2000'})
      ],t('Regjistro ngjarjen','Record event'),async data=>{ await api('simulator/events',{...data,ref:crypto.randomUUID()}) })] : []))]
  },
  async inbox() {
    const rows=await api('inbox')
    const content=el('div',{})
    const search=input('search',t('Kërko përgjigjet','Search replies'),{type:'search'})
    const redraw = () => {
      const query=search.querySelector('input').value.toLocaleLowerCase()
      const visible=rows.filter(x=>[x.name,x.business,x.channel,x.body].some(v=>v.toLocaleLowerCase().includes(query)))
      content.replaceChildren(table([t('Biznesi / kontakti','Business / contact'),t('Kanali','Channel'),t('Përgjigjja','Reply'),t('Data','Date'),t('Statusi','Status')],
        visible.map(x=>[x.business+' / '+x.name,x.channel,x.body,date(x.occurred),t(...intentLabels[x.state])])))
    }
    search.addEventListener('input',redraw)
    redraw()
    const conversations=[...new Map(rows.map(x=>[x.contact+':'+x.channel,x])).values()]
    return [el('div',{class:'stack'},panel(t('Përgjigje të simuluara','Simulated replies'),el('div',{class:'form'},search),content),
      ...(conversations.length ? [form(t('Përditëso bisedën','Update conversation'),[
        choice('conversation',t('Biseda','Conversation'),conversations.map(x=>[x.contact+':'+x.channel,x.name+' · '+x.channel])),
        choice('state',t('Statusi','Status'),options(intentLabels)),input('evidence',t('Dëshmia për çregjistrimin','Evidence for opt-out'))
      ],t('Ruaj statusin','Save status'),async data=>{
        const [contact,channel]=data.conversation.split(':')
        await api('inbox/status',{contact,channel,state:data.state,evidence:data.evidence})
      })] : []))]
  },
  async offers() {
    const rows=await api('offers')
    return [el('div',{class:'stack'},panel(t('Biblioteka e ofertave','Offer library'),
      table([t('Oferta','Offer'),t('Çmimi','Price'),t('Nga','From'),t('Deri më','Until'),t('Përshkrimi','Description')],rows.map(x=>[x.title,money(x.price),date(x.starts),date(x.ends),x.description]))),
      form(t('Shto ofertë','Add offer'),[
        input('title',t('Titulli','Title'),{required:''}),input('price',t('Çmimi në EUR','Price in EUR'),{type:'number',step:'0.01',min:'0',required:''}),
        input('original',t('Çmimi fillestar në EUR','Original price in EUR'),{type:'number',step:'0.01',min:'0'}),
        input('starts',t('Fillon më','Starts at'),{type:'datetime-local',required:''}),input('ends',t('Skadon më','Ends at'),{type:'datetime-local',required:''}),
        input('url',t('Lidhja HTTPS','HTTPS link'),{type:'url'}),input('description',t('Përshkrimi','Description'),{type:'textarea',required:''}),
        input('terms',t('Kushtet','Terms'),{type:'textarea'})
      ],t('Ruaj ofertën','Save offer'),async data=>{await api('offers',{...data,price:Math.round(Number(data.price)*100),
        original:data.original ? Math.round(Number(data.original)*100) : null,starts:new Date(data.starts).toISOString(),ends:new Date(data.ends).toISOString()})}))]
  },
  async sales() {
    const [rows,businesses,offers]=await Promise.all([api('sales'),api('businesses'),api('offers')])
    const notice=feedback()
    const stages=options(stageLabels)
    const board=el('div',{class:'pipeline','aria-label':t('Fazat e shitjeve','Sales stages'),role:'region',tabindex:'0'},stages.map(([key,label])=>{
      const cards=rows.filter(x=>x.stage===key)
      return panel(label,...(cards.length ? cards.map(x=>{
        const move=choice('stage',t('Ndrysho fazën','Change stage'),stages)
        const select=move.querySelector('select')
        select.value=x.stage
        select.addEventListener('change',async()=>{
          select.disabled=true
          try{await api('sales/stage',{id:x.id,stage:select.value});await render()}
          catch(error){select.value=x.stage;report(notice,error)}
          finally{select.disabled=false}
        })
        return el('article',{class:'deal'},el('strong',{},x.title),p(x.business_name+' · '+money(x.value)),
          x.offer_title ? p(x.offer_title) : null,x.closing ? p(date(x.closing)) : null,el('div',{class:'form'},move))
      }) : [p(t('Pa mundësi','No deals'))]))
    }))
    return [el('div',{class:'stack'},board,notice,form(t('Shto mundësi shitjeje','Add deal'),[
      input('title',t('Titulli','Title'),{required:''}),choice('business',t('Biznesi','Business'),[['','—'],...fromRows(businesses)]),
      optionalChoice('offer',t('Oferta','Offer'),[['','—'],...offers.map(x=>[x.id,x.title])]),
      input('value',t('Vlera në EUR','Value in EUR'),{type:'number',min:'0',step:'0.01',required:''}),
      input('closing',t('Mbyllja e pritshme','Expected close'),{type:'datetime-local'})
    ],t('Ruaj mundësinë','Save deal'),async data=>{await api('sales',{...data,value:Math.round(Number(data.value)*100),closing:data.closing?new Date(data.closing).toISOString():null})}))]
  },
  async reports() {
    const rows=await api('reports')
    const rate=(number,total)=>total ? new Intl.NumberFormat(language==='sq'?'sq-AL':'en-IE',{style:'percent',maximumFractionDigits:1}).format(number/total) : '—'
    return [panel(t('Raporti i fushatave të simuluara','Simulated campaign report'),
      p(t('Normat përdorin si emërues mesazhet e dorëzuara te simuluesi. Përgjigjet numërohen një herë për mesazh.','Rates use simulator submissions as the denominator. Replies are counted once per message.')),
      table([t('Fushata','Campaign'),t('Dorëzime','Submissions'),t('Mbërritën','Delivered'),t('Të lexuara','Read'),t('Të pakonfirmuara','Unknown'),t('S’mbërritën','Undelivered'),t('Përgjigje','Replied'),t('Bllokuar','Suppressed'),t('Shpenzuar','Spent')],
        rows.map(x=>[x.name+' · '+x.channel,String(x.submitted),x.delivered+' · '+rate(x.delivered,x.submitted),String(x.read),String(x.unknown),String(x.undelivered),x.replied+' · '+rate(x.replied,x.submitted),String(x.suppressed),money(x.spent)])),
      el('div',{class:'actions'},el('a',{href:'/api/reports.csv',download:''},t('Shkarko CSV','Download CSV')),button(t('Përditëso','Refresh'),render,true)))]
  },
  async automation() {
    const [rules,tasks]=await Promise.all([api('automation'),api('tasks')])
    const triggers={REPLY:deliveryLabels.REPLY,DELIVERED:deliveryLabels.DELIVERED,UNDELIVERED:deliveryLabels.UNDELIVERED,OPTED_OUT:intentLabels.OPTED_OUT}
    const notice=feedback()
    const action=(label,endpoint,data)=>button(label,async event=>{
      const control=event.currentTarget
      control.disabled=true
      try {await api(endpoint,data);await render()} catch(error){report(notice,error)} finally {control.disabled=false}
    },true)
    return [el('div',{class:'stack'},
      panel(t('Rregullat për detyra të brendshme','Internal task rules'),
        table([t('Rregulli','Rule'),t('Kur ndodh','Trigger'),t('Kanali','Channel'),t('Detyra','Task'),t('Vonesa në minuta','Delay in minutes'),t('Veprimi','Action')],
          rules.map(x=>[x.name,t(...triggers[x.trigger]),x.channel||t('Të gjithë','All'),x.task_title,String(x.delay_minutes),
            action(x.enabled?t('Çaktivizo','Disable'):t('Aktivizo','Enable'),'automation/toggle',{id:x.id,enabled:!x.enabled})]))),
      panel(t('Detyrat e krijuara','Generated tasks'),
        table([t('Detyra','Task'),t('Kontakti','Contact'),t('Afati','Due'),t('Veprimi','Action')],tasks.map(x=>[x.title,x.contact,date(x.due),
          x.completed?t('Përfunduar','Completed'):action(t('Përfundo','Complete'),'tasks/complete',{id:x.id})]))),notice,
      form(t('Krijo rregull','Create rule'),[
        input('name',t('Emri','Name'),{required:''}),choice('trigger',t('Kur ndodh','Trigger'),options(triggers)),
        optionalChoice('channel',t('Kanali','Channel'),[['',t('Të gjithë','All')],...channels]),
        input('task',t('Titulli i detyrës','Task title'),{required:''}),
        input('delay',t('Vonesa në minuta','Delay in minutes'),{type:'number',min:'0',max:'10080',value:'0',required:''})
      ],t('Ruaj rregullin','Save rule'),async data=>{await api('automation',{...data,delay:Number(data.delay)})}))]
  },
  async billing() {
    const rows=await api('reports')
    return [panel(t('Përdorimi dhe kostot e simuluara','Simulated usage and cost'),table([t('Fushata','Campaign'),t('Parashikimi','Estimate'),t('Buxheti','Budget'),t('Shpenzuar','Spent')],
      rows.map(x=>[x.name,x.estimated===null?'—':money(x.estimated),money(x.budget),money(x.spent)])))]
  },
  integrations() {
    return [panel(t('Kanalet e mesazheve','Messaging channels'),table([t('Kanali','Channel'),t('Lidhja','Connection')],channels.map(([,label])=>[label,t('Vetëm simulim','Simulation only')]).concat([['RCS',t('Në zhvillim','In development')],['Email',t('Në zhvillim','In development')]])))]
  },
  async settings() {
    const rows=await api('audit')
    return [panel(t('Historiku i auditimit','Audit history'),table([t('Veprimi','Action'),t('Objekti','Entity'),t('Koha','Time')],rows.map(x=>[x.action,x.entity,date(x.at)])))]
  }
}
document.documentElement.dataset.theme=localStorage.getItem('theme')||'light'
try { user=await api('me') } catch { user=null }
render()

CREATE TABLE IF NOT EXISTS organizations(id TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, org TEXT NOT NULL REFERENCES organizations(id), email TEXT NOT NULL UNIQUE, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('owner','analyst')));
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS categories(org TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, name TEXT NOT NULL, parent TEXT, PRIMARY KEY(org,id), FOREIGN KEY(org,parent) REFERENCES categories(org,id));
CREATE UNIQUE INDEX IF NOT EXISTS category_name ON categories(org,coalesce(parent,''),lower(name));
CREATE TABLE IF NOT EXISTS businesses(org TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, name TEXT NOT NULL, legal_name TEXT, registration TEXT, size TEXT, country TEXT NOT NULL CHECK(country IN ('XK','AL')), municipality TEXT, city TEXT, address TEXT, website TEXT, notes TEXT, category TEXT, PRIMARY KEY(org,id), FOREIGN KEY(org,category) REFERENCES categories(org,id));
CREATE UNIQUE INDEX IF NOT EXISTS business_registration ON businesses(org,country,registration) WHERE registration IS NOT NULL;
CREATE TABLE IF NOT EXISTS contacts(org TEXT NOT NULL, id TEXT NOT NULL, business TEXT NOT NULL, name TEXT NOT NULL, position TEXT, email TEXT, phone TEXT NOT NULL, language TEXT NOT NULL CHECK(language IN ('sq','en')), source TEXT NOT NULL, PRIMARY KEY(org,id), UNIQUE(org,phone), FOREIGN KEY(org,business) REFERENCES businesses(org,id));
CREATE TABLE IF NOT EXISTS consent_events(seq INTEGER PRIMARY KEY AUTOINCREMENT, org TEXT NOT NULL, contact TEXT NOT NULL, channel TEXT NOT NULL CHECK(channel IN ('sms','viber','whatsapp','all')), active INTEGER NOT NULL CHECK(active IN (0,1)), purpose TEXT NOT NULL DEFAULT 'marketing', evidence TEXT NOT NULL, at INTEGER NOT NULL, FOREIGN KEY(org,contact) REFERENCES contacts(org,id), CHECK(channel!='all' OR active=0));
CREATE INDEX IF NOT EXISTS consent_latest ON consent_events(org,contact,channel,seq DESC);
CREATE TABLE IF NOT EXISTS segments(org TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, name TEXT NOT NULL, rules TEXT NOT NULL, PRIMARY KEY(org,id));
CREATE TABLE IF NOT EXISTS campaigns(org TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, name TEXT NOT NULL, channel TEXT NOT NULL CHECK(channel IN ('sms','viber','whatsapp')), segment TEXT, template TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('draft','scheduled','paused','running','completed','cancelled')), due INTEGER NOT NULL, expires INTEGER NOT NULL CHECK(expires>due), budget INTEGER NOT NULL CHECK(budget>0), spent INTEGER NOT NULL DEFAULT 0 CHECK(spent>=0 AND spent<=budget), PRIMARY KEY(org,id), FOREIGN KEY(org,segment) REFERENCES segments(org,id));
CREATE TABLE IF NOT EXISTS approvals(org TEXT NOT NULL, campaign TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id), at INTEGER NOT NULL, estimated INTEGER NOT NULL, PRIMARY KEY(org,campaign), FOREIGN KEY(org,campaign) REFERENCES campaigns(org,id));
CREATE TABLE IF NOT EXISTS jobs(org TEXT NOT NULL, campaign TEXT NOT NULL, contact TEXT NOT NULL, id TEXT NOT NULL UNIQUE, body TEXT NOT NULL, cost INTEGER NOT NULL CHECK(cost>0), status TEXT NOT NULL CHECK(status IN ('QUEUED','SUBMITTED','SUPPRESSED','EXPIRED','CANCELLED','FAILED')), PRIMARY KEY(org,campaign,contact), FOREIGN KEY(org,campaign) REFERENCES campaigns(org,id), FOREIGN KEY(org,contact) REFERENCES contacts(org,id));
CREATE INDEX IF NOT EXISTS jobs_queue ON jobs(status,org,campaign);
CREATE TABLE IF NOT EXISTS message_events(id INTEGER PRIMARY KEY, job TEXT NOT NULL REFERENCES jobs(id), status TEXT NOT NULL, at INTEGER NOT NULL, UNIQUE(job,status));
CREATE TABLE IF NOT EXISTS audit_logs(seq INTEGER PRIMARY KEY, org TEXT NOT NULL REFERENCES organizations(id), actor TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL, at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS jobs_tenant_id ON jobs(org,id);
CREATE TABLE IF NOT EXISTS transport_events(
  org TEXT NOT NULL, job TEXT NOT NULL, ref TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('DELIVERED','READ','UNDELIVERED','DELIVERY_UNKNOWN','REPLY')),
  occurred INTEGER NOT NULL, received INTEGER NOT NULL, body TEXT,
  PRIMARY KEY(org,ref), FOREIGN KEY(org,job) REFERENCES jobs(org,id),
  CHECK((kind='REPLY')=(body IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS transport_by_job ON transport_events(org,job,occurred);
CREATE TABLE IF NOT EXISTS conversation_states(
  org TEXT NOT NULL, contact TEXT NOT NULL, channel TEXT NOT NULL CHECK(channel IN ('sms','viber','whatsapp')),
  state TEXT NOT NULL CHECK(state IN ('REPLIED','INTERESTED','NOT_INTERESTED','FOLLOW_UP_REQUIRED','CONVERTED','OPTED_OUT')),
  updated INTEGER NOT NULL, PRIMARY KEY(org,contact,channel),
  FOREIGN KEY(org,contact) REFERENCES contacts(org,id)
);
CREATE TABLE IF NOT EXISTS offers(
  org TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, title TEXT NOT NULL,
  description TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>=0), original INTEGER CHECK(original>=price),
  starts INTEGER NOT NULL, ends INTEGER NOT NULL CHECK(ends>starts), url TEXT, terms TEXT,
  PRIMARY KEY(org,id)
);
CREATE TABLE IF NOT EXISTS deals(
  org TEXT NOT NULL, id TEXT NOT NULL, business TEXT NOT NULL, offer TEXT, title TEXT NOT NULL,
  stage TEXT NOT NULL CHECK(stage IN ('potential','eligible','scheduled','sent','replied','interested','meeting','quotation','negotiation','converted','lost','blocked')),
  value INTEGER NOT NULL CHECK(value>=0), closing INTEGER, updated INTEGER NOT NULL,
  PRIMARY KEY(org,id), FOREIGN KEY(org,business) REFERENCES businesses(org,id),
  FOREIGN KEY(org,offer) REFERENCES offers(org,id)
);
CREATE INDEX IF NOT EXISTS deals_stage ON deals(org,stage);
CREATE TABLE IF NOT EXISTS campaign_offers(
  org TEXT NOT NULL,campaign TEXT NOT NULL,offer TEXT NOT NULL,PRIMARY KEY(org,campaign),
  FOREIGN KEY(org,campaign) REFERENCES campaigns(org,id), FOREIGN KEY(org,offer) REFERENCES offers(org,id)
);
CREATE TABLE IF NOT EXISTS workflow_rules(
  org TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, name TEXT NOT NULL,
  trigger TEXT NOT NULL CHECK(trigger IN ('REPLY','DELIVERED','UNDELIVERED','OPTED_OUT')),
  channel TEXT CHECK(channel IN ('sms','viber','whatsapp')), task_title TEXT NOT NULL,
  delay_minutes INTEGER NOT NULL CHECK(delay_minutes BETWEEN 0 AND 10080),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)), PRIMARY KEY(org,id)
);
CREATE TABLE IF NOT EXISTS sales_tasks(
  org TEXT NOT NULL, id TEXT NOT NULL, job TEXT NOT NULL, workflow TEXT NOT NULL,
  title TEXT NOT NULL, due INTEGER NOT NULL, completed INTEGER, PRIMARY KEY(org,id), UNIQUE(org,job,workflow),
  FOREIGN KEY(org,job) REFERENCES jobs(org,id), FOREIGN KEY(org,workflow) REFERENCES workflow_rules(org,id)
);
CREATE TABLE IF NOT EXISTS message_templates(
  org TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('whatsapp','viber','sms')),
  language TEXT NOT NULL CHECK(language IN ('sq','en')), PRIMARY KEY(org,id)
);
CREATE TABLE IF NOT EXISTS template_versions(
  org TEXT NOT NULL, template TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0),
  body TEXT NOT NULL, created INTEGER NOT NULL, approved INTEGER, approved_by TEXT REFERENCES users(id),
  PRIMARY KEY(org,template,version), FOREIGN KEY(org,template) REFERENCES message_templates(org,id),
  CHECK((approved IS NULL)=(approved_by IS NULL))
);
CREATE TABLE IF NOT EXISTS campaign_template_versions(
  org TEXT NOT NULL, campaign TEXT NOT NULL, template TEXT NOT NULL, version INTEGER NOT NULL,
  PRIMARY KEY(org,campaign), FOREIGN KEY(org,campaign) REFERENCES campaigns(org,id),
  FOREIGN KEY(org,template,version) REFERENCES template_versions(org,template,version)
);
CREATE TABLE IF NOT EXISTS ai_requests(
  org TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, month TEXT NOT NULL,
  fingerprint TEXT NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('pending','completed','failed')), token_charge INTEGER NOT NULL,
  actual_tokens INTEGER, result TEXT, started INTEGER NOT NULL, PRIMARY KEY(org,id)
);
CREATE UNIQUE INDEX IF NOT EXISTS ai_request_active ON ai_requests(org,fingerprint) WHERE state IN ('pending','completed');
CREATE INDEX IF NOT EXISTS ai_request_usage ON ai_requests(org,month);

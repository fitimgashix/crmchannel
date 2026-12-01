# Database schema

The executable sandbox schema is in [schema.sql](schema.sql). SQLite enforces foreign keys on every application connection.

| Tables | Relationships and invariants |
| --- | --- |
| organizations, users, sessions | Each user belongs to one organization. Each session stores the hash of a random token and its expiry. |
| categories, businesses, contacts | Categories can reference another category in the same organization. Businesses reference one category. Multiple contacts may reference one business. Phone numbers are unique per organization. |
| consent_events | Each event references an organization-scoped contact and records channel, purpose, evidence, state and recording time. The most recent applicable event controls eligibility. A global opt-out applies until evidence of new channel-specific consent is recorded. |
| segments | Each organization owns its saved JSON rule trees. |
| campaigns, approvals, jobs, message_events | A campaign can reference a same-tenant segment. Approval and job creation share a transaction. Jobs bind campaign to same-tenant contact and snapshot the body and estimated unit charge. A unique campaign/contact constraint prevents duplicates. Events record simulator outcomes. |
| audit_logs | Tenant-scoped events record actors and object identifiers for stored mutations and simulator outcomes. |

The sandbox enforces API tenant scope and composite foreign keys. PostgreSQL RLS, full membership RBAC, channel addresses, template versioning, webhooks, inbox, sales, workflows, and the financial ledger still require migrations.

## Sandbox operations migration

The additional tables are created through additive statements when the application opens the database.

- `transport_events` stores replay-keyed simulator events with both occurrence and receipt times. It references a tenant-scoped submitted job. A positive read or delivery receipt takes precedence over failure or unknown events in the projection.
- `conversation_states` tracks the conversation independently per contact and channel. Recognized opt-out replies append an appropriate consent event.
- `offers` stores pricing, validity and terms. `campaign_offers` links a campaign to its organization’s offer. Approved jobs persist rendered offer details.
- `deals` links an opportunity to a business and optional offer, with a constrained stage and integer minor-unit value.
- `workflow_rules` and `sales_tasks` create and track internal follow-up work. Each task is unique per organization, job and applicable rule.

## Template and AI migration

`message_templates` stores organization, channel and language. `template_versions` stores immutable text and records when and by whom a version was approved. Draft campaigns link to a specific approved version through `campaign_template_versions` and store a copy of the selected text. Creating a new version preserves the text already selected by campaigns.

`ai_requests` holds per-organization prompt fingerprints, provider and model names, UTC usage month, expected or reported tokens, and validated drafts. Its partial unique index prevents concurrent identical calls and supports reuse of completed results.

# Development progress

| Phase | Status |
| --- | --- |
| 01 Requirements and architecture | Sandbox architecture and production roadmap documented. |
| 02 Database, identity, tenant isolation | SQLite schema, cookie authentication and tenant scoping in place. PostgreSQL RLS, MFA and full roles remain. |
| 03 CRM and categorization | Create and list businesses and contacts, add hierarchical categories. Editing, multiple assignments, merge and advanced categorization remain. |
| 04 Import and consent | CSV preview, mapping, normalized phone format, duplicates and atomic commit. XLSX, external sources, post-commit rollback, merge and consent review tools remain. |
| 05 Segmentation | Dynamic rule trees with nested boolean groups in the API and basic filters in the UI. Static lists and interaction filters remain. |
| 06 Campaigns and templates | Draft, deterministic rendering, SMS estimation, preview and explicit sandbox approval. Reusable template versions, attachments and full campaign wizard remain. |
| 07 Queue and abstraction | Persistent transactional simulator, pause/resume, cancellation, expiry, duplicate constraints and campaign budgets. Redis, advanced retries, rate controls and provider interfaces remain. |
| 08–11 Messaging providers and delivery | Simulator submission events only. Live adapters, provider callbacks and delivery reconciliation remain. |
| 12–14 Inbox, AI, sales and workflows | Pending. |
| 15–16 Reporting and billing | Dashboard based on sandbox records, cost estimation and a simulated spend counter. Detailed reporting, billing ledger and reconciliation remain. |
| 17 Platform administration | Pending. |
| 18–19 Security and verification | Initial sandbox security controls and acceptance checks. Production security and load verification remain. |
| 20 Deployment | Cloud sandbox only. Production deployment, providers and operating procedures remain. |

The initial workspace had no project checkout. Files are preserved in this workspace. See the development plan and provider requirements for dependencies.

## 0.2.0 handoff

| Phase | Added | Still open |
| --- | --- | --- |
| 06 | Offers with pricing, validity and deterministic template variables | Reusable versioned templates, attachments and full wizard |
| 08–11 | Sandbox delivery/read/failure/unknown event projection, signed simulator callbacks, replay handling | Live WhatsApp, Viber and SMS adapters, live callbacks and reconciliation |
| 12 | Searchable simulated inbox, conversation states and opt-out reply processing | Live inbound, reply transport, assignment, saved replies and media |
| 13 | Verified offer data wired into deterministic campaign personalization | Model gateway, AI-generated drafts, classifications and sales assistance |
| 14 | Twelve-stage sales board and event-triggered internal tasks | Custom stages, richer workflow builder, approved outbound workflows and attribution |
| 15–16 | Per-campaign counts and rates, CSV export and estimated versus simulated spending | Advanced reporting, ledger, invoices and provider reconciliation |
| 18–20 | Expanded acceptance checks, containerized sandbox and deployment instructions | Production infrastructure, security audit, load testing and live deployment |

Provider sender onboarding and live tests are still gated by external accounts, credentials, contracts and authorization. AI provider credentials and authorization are required for live model validation. Production engineering work remains as listed above and in the original phase table.

## 0.3.0 handoff

Phase 06 now has reusable channel-specific template versions and approval. Campaigns pin approved versions. The production template sync and channel approval workflow remain open.

Sections 09 and 13 of the product requirements have a campaign-level draft generator with an optional OpenAI Responses adapter, validated variants, cached completions and per-organization token accounting. Actual provider invoicing, alternate model routing, conversation assistance and live validation remain open. External model activation requires credentials and explicit authorization. The current preview has AI generation disabled.

The live WhatsApp, Viber and SMS transport, infrastructure migration, production security review, super administrator environment and billing reconciliation remain open.

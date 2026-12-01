# Sandbox HTTP API

All routes start with `/api/`. POST bodies are JSON. Authenticated routes use the session cookie created by login or registration. Money is expressed as integer EUR cents. Date inputs are ISO timestamps with timezone offsets and returned database dates are epoch milliseconds.

| Method | Route | Behavior |
| --- | --- | --- |
| POST | register, login | Registration accepts name, email, password. Login accepts email, password. |
| GET | me, dashboard, audit | Identity, scoped totals and event history. |
| POST | logout | Revoke the current session. |
| GET | businesses, contacts, categories, segments, campaigns, messages | List tenant records. Messages returns up to 250 records. |
| POST | businesses | Create a business with name and country XK or AL. |
| POST | contacts | Add a name, phone and source to an existing business. |
| POST | categories | Add name and optional parent ID. |
| POST | consent | Record contact ID, channel, active boolean and evidence. Channel all supports withdrawal. |
| POST | imports/preview, imports | Input includes CSV text, business ID, source and optional mapping. Preview rolls back. Commit succeeds only if every row validates. |
| POST | segments | Accepts name and a rule tree with and, or, not and eq operators. Eq supports country, city, category ID, language and size. |
| POST | campaigns | Create a draft with name, channel, optional segment, template, due, expires and budget. |
| GET | campaigns/{id}/preview | Return eligible count, units, cost, sample and revision digest. |
| POST | campaigns/{id}/approve | Require the latest preview revision. Atomically approve and enqueue a simulation. |
| POST | campaigns/{id}/pause, resume, cancel | Update dispatch state. |

Errors return an error field and, for rejected imports, row details. Write access requires the owner role. Public routes are limited to registration and login.

## Simulator operations

| Method | Route | Behavior |
| --- | --- | --- |
| POST | simulator/events | Owner-only simulation. Accepts job, kind, optional stable ref, and body for REPLY. |
| POST | webhooks/simulator | Optional signed callback with job, ref, kind, timestamp in occurred, and body for REPLY. Returns duplicate for an identical replay. |
| GET | inbox | Return recent simulated replies with their conversation state. |
| POST | inbox/status | Set contact, channel and state. OPTED_OUT requires evidence. |
| GET, POST | offers | List and create commercial offers. Amounts use cents. |
| GET, POST | sales | List and create sales opportunities. |
| POST | sales/stage | Move a deal by ID and stage. |
| GET, POST | automation | List and create internal task rules with name, trigger, optional channel, task title in task, and delay in minutes. |
| POST | automation/toggle | Enable or disable a rule by ID and boolean enabled value. |
| GET | tasks | List recent generated tasks. |
| POST | tasks/complete | Mark a task complete by ID. |
| GET | reports, reports.csv | Return tenant campaign metrics in JSON or CSV. |

The callback uses lowercase hex HMAC-SHA256 of the literal timestamp string followed by a period and the raw JSON bytes. Provide the timestamp in `x-lidhja-timestamp` as epoch milliseconds and the digest in `x-lidhja-signature`. Requests outside the five-minute signature window are rejected. The secret is bound to the organization specified by server configuration. A request body cannot select another tenant. Allowed kinds are DELIVERED, READ, UNDELIVERED, DELIVERY_UNKNOWN and REPLY.

## Template and AI routes

| Method | Route | Behavior |
| --- | --- | --- |
| GET | templates | List template versions and approval timestamps. |
| POST | templates | Create a template with name, channel, language and body, or append a version with template ID in template and new body. |
| POST | templates/approve | Approve a specific version using template and version. |
| POST | campaigns | May pin an approved version through template_id and template_version. Its channel must match the campaign. |
| GET | ai/status | Give the organization’s enablement state and current UTC-month token usage. |
| POST | ai/drafts | Owner-only generation from offer, category, channel, language and tone. Returns two editable variants and a cached flag. |

AI tones are formal, friendly and concise. Languages are sq and en. A matching in-flight request returns 409, and exhausted allowance returns 429.

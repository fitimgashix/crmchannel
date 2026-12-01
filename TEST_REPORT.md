# Test report

Verified in the Cloud environment with Node.js 24 and a temporary SQLite database.

| Check | Scope |
| --- | --- |
| Worker restart | Reopening the database and rerunning dispatch produces one submission, one spend charge and no delivered or read event. |
| Suppression | A global withdrawal recorded after approval blocks dispatch and spending. |
| Approval and budget | A stale snapshot or insufficient budget blocks approval. Four independent worker threads dispatch nine jobs within the exact approved budget. |
| Cancellation and expiry | Cancellation blocks queued work. Paused campaigns expire without submission. |
| Tenant isolation | Cross-tenant references and approval fail. HTTP sessions isolate campaign reads and writes. Anonymous contact requests fail. |
| Imports | A preview leaves the database unchanged. An invalid import rolls back the entire batch. Imports do not grant consent. |
| Personalization | Nested filter evaluation and GSM-7 and Unicode segment boundaries are covered. |
| Browser | Headless Chromium at 390 × 844 verifies registration, business and contact creation, consent, personalization preview, approval, worker submission, page width, language and theme. |

Use `npm test` and `python test/browser.py` to reproduce. The browser suite requires Playwright and Chromium. Live delivery, provider downtime, callback replay, production performance, full accessibility and security audits remain pending.

## 0.2.0

The 13-test Node.js suite includes signature expiry and tampering, duplicate and out-of-order receipts, tenant-scoped receipt handling, STOP reply withdrawal, offer rendering, sales stage isolation, and idempotent workflow task creation. The expanded Chromium flow covers inbox replies, workflow execution and task completion, CSV download, offer entry and deal stage updates.

The same Chromium scenario passed against the Docker Compose stack on a disposable local port. After restarting both containers, the worker's SQLite connection could still read the completed workflow task created by the web process.

## 0.3.0

The 18-test Node suite includes template review and immutable version selection, tenant separation, scoped AI enablement, cache and reservation behavior, invalid model output handling and the OpenAI adapter contract with an injected transport. The mobile Chromium scenario verifies creation, approval, revision and campaign selection of a template version. Live AI and messaging providers remain unverified.

The updated Chromium flow also passed against the 0.3.0 Docker Compose image using the shared-volume web and worker services.

# Architecture

The delivery path starts with a single-organization membership per sandbox user and a modular HTTP application backed by SQLite WAL. An independent worker shares the database and atomically claims due recipients. The simulator and its event ledger live in the same transaction, so local worker interruption rolls back both submission and its effects. Customer data is scoped by organization at the API and by composite foreign keys. The sandbox has no external transport.

The production target is PostgreSQL with tenant RLS, managed authentication and MFA, Redis/BullMQ for dispatch, and a transactional outbox with a persistent worker. External provider calls cannot share the database transaction. Persist a submission intent, use provider idempotency where available, and reconcile ambiguous results before considering another attempt or a fallback. Account separately for submission, verified delivery, and conversational intent. Approval should bind the recipient snapshot, template version, sender configuration, schedule, expiry, and budget. Recheck permission at dispatch.

Store monetary values in integer minor units for the sandbox. Production pricing must account for per-segment charges, currencies, quote validity and provider reconciliation. Keep provider credentials in a secret manager and bind verified callbacks to the specific provider account before resolving tenant ownership.

AI belongs behind a structured gateway with per-organization spend caps. Generate reusable template drafts from approved offer data, then render recipient variables deterministically after approval. CRM and messaging authorization remain conventional program logic.

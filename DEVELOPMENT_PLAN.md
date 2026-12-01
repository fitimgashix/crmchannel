# Development plan

1. Establish architecture, invariants, delivery phases and activation gates.
2. Implement scoped authentication and data storage, CRM, categories, validated import, consent and audience filters.
3. Implement campaign configuration, approval snapshots, persistent scheduling and a transactional simulator. Verify suppression, cancellation, restart recovery, budget and tenant isolation.
4. Move persistence to PostgreSQL with RLS and managed identity. Introduce the production outbox and queue. Verify under worker concurrency and load.
5. Implement and certify account-specific WhatsApp, Viber and SMS adapters and webhook normalization. Implement the inbox and verify supported replies.
6. Add AI template drafts and sales assistance, pipeline and workflow execution, reporting, billing, and audited platform administration.
7. Complete end-to-end and operational verification before deployment and authorized live activity.

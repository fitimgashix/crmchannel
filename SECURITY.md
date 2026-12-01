# Security status

The sandbox uses salted scrypt hashes, hashed expiring session tokens, HttpOnly and SameSite cookies, parameterized queries, a restrictive content security policy, bounded JSON payloads and authentication throttling. Set COOKIE_SECURE=1 behind HTTPS. API queries scope all tenant records to the authenticated organization. Composite foreign keys enforce scope on dependent rows.

Consent is validated at approval and again in the worker's dispatch transaction. The same transaction logs status and spending. Simulator acceptance only changes the job to SUBMITTED. The sandbox cannot contact external recipients.

Production gates include managed identity and MFA, PostgreSQL RLS, administrator separation, production-grade throttling, offsite backups and restore drills, retention and subject-rights workflows, secure media storage, provider credential encryption, verified callbacks, monitoring and independent security review. The SQLite database contains contact data and consent evidence in plaintext on disk. Protect its directory and use test data in shared previews.

Simulator callbacks are disabled by default. When enabled, the server authenticates exact request bytes, requires a recent signed timestamp, binds the signing secret to a configured tenant and rejects replay-key conflicts. Internal workflow rules create tasks only. CSV campaign export guards spreadsheet formula prefixes.

AI draft calls require an owner session and server configuration scoped to exactly one organization. The application submits the selected category name and offer title and description, plus drafting options. Keep confidential or personal information out of offer titles and descriptions used for generation. The adapter sets store=false for the Responses API. Review the provider’s data terms for the approved account before enabling it. Generated text is untrusted until a person reviews it and approves a version. Sandbox template approval and channel-provider template approval are separate processes.

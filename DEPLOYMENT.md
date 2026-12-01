# Deployment

Run Node.js 24+ app and worker as separate persistent processes. Use one local writable volume. Set DB_PATH consistently for both processes. The application binds to 127.0.0.1 by default. For the authenticated Cloud HTTPS preview bind to 0.0.0.0 and set COOKIE_SECURE=1. The environment's preview proxy handles HTTPS.

This configuration is for the sandbox. Multi-host deployment requires PostgreSQL, production authentication, managed queue infrastructure and a verified backup strategy. Validate database restoration, rollback, worker liveness, error alerts and provider rate and cost handling before production activation. Keep simulator data separate from production data.

## Containerized sandbox

Run `docker compose up --build --wait`. The web app and worker use the same versioned image, run as a non-root user, and share the named sandbox database volume. The web service binds to loopback and checks its HTTP endpoint. Take a verified SQLite backup before any schema or image change. Use `docker compose down` to stop the stack while retaining the volume.

Leave the simulator callback disabled by default. For a sandbox integration test, configure SIMULATOR_WEBHOOK_ORG to the test organization UUID and SIMULATOR_WEBHOOK_SECRET to an independent high-entropy secret of at least 32 characters. Use HTTPS for remote testing. Direct simulator callbacks cannot originate or route live messages.

## Optional AI draft generation

Keep the AI configuration blank until the organization owner authorizes paid model use and the operator approves sharing the selected offer fields with the provider. After authorization, provide `AI_PROVIDER=openai`, `AI_AUTHORIZED_ORG` (the UUID returned by `GET /api/me` for the intended organization), `AI_OPENAI_MODEL` (a model supporting Responses API structured output), `AI_OPENAI_API_KEY` and `AI_MONTHLY_TOKEN_LIMIT` through the deployment secret manager. A restart applies the configuration.

Draft generation reserves a conservative input allowance and 1,200 output tokens before requesting the provider. When usage is reported, the reservation is replaced by the reported count. Ambiguous failures retain the allowance. The usage window is the UTC calendar month. Cached results use no new request. A token limit controls application request admission. Provider invoices depend on model pricing and must be checked separately.

## Private Cloud preview

From the workspace, run `docker compose -p lidhja-preview -f compose.yaml -f compose.preview.yaml up -d --wait`. The overlay binds port 3000 for the authenticated Cloud preview and mounts the existing workspace database at `./data`. The detached services use a restart policy and remain independent of a terminal session while the Cloud environment is running. The preview requires the ChatGPT account with access to this environment.

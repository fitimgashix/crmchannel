# Changelog

## 0.1.0

- Added an Albanian-first, bilingual CRM and campaign sandbox with light and dark modes.
- Added organization registration, scoped CRM records, hierarchical categories, CSV preview and import, consent events and dynamic segments.
- Added deterministic campaign rendering, SMS segment estimation, preview-bound approval, persisted scheduling, dispatch simulation and audit history.
- Added automated verification for consent withdrawal, budget and dispatch concurrency, recovery, cancellation, tenant references and imports.

## 0.2.0

- Added a simulator event endpoint, optional signed simulator callbacks, replay protection, and delivery state projection.
- Added a searchable sandbox inbox and channel-specific consent withdrawal on recognized STOP replies.
- Added an offer library, offer-backed campaign template variables, and a twelve-stage sales board.
- Added event-based internal task rules, campaign reporting and CSV export, and estimated and simulated cost views.
- Added Docker Compose deployment for separate web and worker containers on a shared persistent volume.

## 0.3.0

- Added a versioned template library with explicit approval and campaign version pinning.
- Added optional OpenAI draft generation with structured output, tenant-scoped response caching, concurrent request reservations and a monthly token meter.

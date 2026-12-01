# Lidhja

Albanian-first CRM and campaign sandbox for Kosovo and Albania, with English and EUR support. It stores organization data and processes campaigns through a persistent local worker. Every messaging channel is simulated.

## Run

Use Node.js 24 or newer. Start the HTTP app with `npm start` and the independent worker with `npm run worker` from this directory. Open `http://127.0.0.1:3000` on the computer running the app. Both processes must use the same `DB_PATH`. The default database is `data/lidhja.sqlite`.

Register an organization, create a business and an authorized contact, record channel consent and its evidence, then create and preview a campaign. Approve the simulation from the preview and refresh Messages to see the worker result. Use test data for the sandbox.

Run `npm test` for automated checks. Run `python test/browser.py` with Playwright and Chromium installed for the browser flow.

See [Progress](PROGRESS.md), [Deployment](DEPLOYMENT.md), and [Provider requirements](PROVIDER_REQUIREMENTS.md) for scope and activation gates.

## Test replies and delivery

After a simulated submission, open **Messages** and record a simulator event. A **Reply** appears in the inbox. A reply containing only a supported opt-out keyword, such as STOP or NDAL, withdraws that contact's marketing consent for the channel. You can create an internal-task rule in **Automation** before recording an event and complete the task from the same screen. Reports distinguish submission, delivery, undelivered status and unknown delivery. All events and costs in this configuration are simulated.

Use **Offers** to add a verified offer and choose it while creating a draft. The campaign schedule must fit the offer period. **Sales** tracks deals across twelve stages. **Reports** provides CSV export.

Run `docker compose up --build --wait` for the containerized sandbox. It binds to loopback by default. Set `LIDHJA_PORT` to change the host port.

## Template library and optional AI drafts

Use **Templates** to create a draft, approve a version, and reuse it in a campaign. Adding a new draft version preserves previous versions. Campaign approval is separate from template approval, and campaign execution still uses the sandbox transport.

An authorized OpenAI adapter can generate two editable variants using a selected offer and category. The feature is off by default. See [Deployment](DEPLOYMENT.md) for activation and metering.

## GitHub Codespaces

Store the code in a private GitHub repository. On the repository page, select **Code → Codespaces → Create codespace**. After initialization, open **Ports → Lidhja → Open in Browser** if the browser tab does not open automatically. Keep the forwarded port private. The startup script runs the app and worker in the same Codespace. Its SQLite data lives under `data/` in that Codespace and is excluded from Git. A new Codespace starts with an empty database. A Codespace needs to be running to serve the app, and usage is subject to the GitHub account’s quota and billing settings.

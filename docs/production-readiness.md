# FlowForge production readiness

## Required deployment sequence

1. Provide a MySQL `DATABASE_URL` and run `pnpm db:migrate` against the target database. In the included Compose setup, the one-shot `migrate` service waits for database health and completes migrations before the application starts.
2. Build with `pnpm build` and run the generated server with `pnpm start`.
3. Keep `FLOWFORGE_EXECUTION_WORKER=true` and `FLOWFORGE_TRIGGER_SCHEDULER=true` only on instances allowed to process jobs. Multiple instances are safe for queue claiming, but should share the same database.
4. Configure provider credentials in the deployment secret manager. Do not put credentials in workflow JSON, browser storage, or the database. HTTP references use `FLOWFORGE_CREDENTIAL_<REFERENCE_ID>`; AI provider settings use the provider's configured environment credential.
5. Put the application behind HTTPS. Live HTTP integrations reject non-HTTPS destinations, and cookie-authenticated state changes require the per-session `x-csrf-token` header.
6. Configure `JWT_SECRET` with a unique high-entropy value. Expose `/ready` to the load balancer and keep `/metrics` restricted to your internal network or monitoring agent.
7. For MFA, keep `MFA_ENCRYPTION_KEY` stable and secret. For SSO, configure `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, and the exact registered `OIDC_REDIRECT_URI`; the app does not enable the SSO button until those values exist.

The application container runs as the unprivileged `node` user. Docker build context exclusions are maintained in `.dockerignore`; do not add local secret files to the build context.

## Trigger behavior

- Webhook triggers are created through the authenticated trigger API. The returned secret is shown only at creation time; send it in `x-flowforge-webhook-secret`.
- Schedule triggers use `every:<number><s|m|h|d>` intervals, for example `every:5m`.
- Trigger dispatch creates the execution, queue job, and initial execution event transactionally when MySQL is configured.

## Verification

Run `pnpm typecheck`, `pnpm build`, `pnpm test:ci`, and `DATABASE_URL=<target> pnpm db:check` before deployment. The Anthropic readiness test is intentionally separate because it requires a real provider credential.

See [the phasewise production roadmap](phasewise-production-roadmap.md) for approval gates and the current phase audit.

## Still requiring an external account decision

MFA and SSO are not enabled by default because production authentication needs a selected identity provider, tenant, redirect URI, domain policy, recovery policy, and secret storage. Configure those choices before enabling an OIDC/SAML adapter; do not ship a pretend local-only MFA or SSO implementation as a customer security control.

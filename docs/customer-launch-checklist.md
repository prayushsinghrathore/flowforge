# Customer launch checklist

This checklist is the remaining external activation work. It cannot be completed by source-code changes alone.

## Infrastructure

- Create managed MySQL and set `DATABASE_URL`.
- Run `pnpm db:migrate` once against the target database.
- Set a unique `JWT_SECRET`; keep `MFA_ENCRYPTION_KEY` stable if used separately.
- Deploy the included `Dockerfile` or compose baseline behind HTTPS.
- Configure DNS, TLS renewal, backups, point-in-time recovery, and a restore drill.
- Route `/ready` to the load balancer health check and protect `/metrics` to the monitoring network.

## Providers and identity

- Add provider credentials through the deployment secret manager, never workflow data.
- Register the exact OIDC callback URL and set the five `OIDC_*` variables.
- Test MFA enrollment, recovery-code use, disable/re-enrollment, SSO login, disabled-user behavior, and logout.
- Select and configure an email provider before enabling invitation delivery or password recovery.

## Customer and commercial operations

- Select billing provider and plans; implement webhook reconciliation before charging customers.
- Publish counsel-reviewed Terms, Privacy, DPA, subprocessor, retention, and deletion policies.
- Define support ownership, incident response, SLA, rate limits, quotas, and data residency.
- Run hosted CI, dependency/security scans, an external penetration test, and a backup restoration test.

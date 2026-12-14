# Integrated LoadLink release — 14 December 2026
Combined auth, listing, moderation, caching and monitoring work plus Firebase notifications and consent prompt. Production remains unchanged until release gates pass.

## Provider contract
- Supabase: canonical identity, sessions, RLS, notifications, listings and Control Centre decisions. Review staged SQL against existing schema; never expose service-role credentials.
- Brevo: Supabase Auth SMTP for verification and recovery. Test registered and unknown addresses without account disclosure. Email and document verification are separate.
- Cloudflare: Turnstile challenges and separate TURN call configuration. Verify server-side challenge enforcement, allowed origins and preview configuration.
- Upstash: public listings only, short TTL, environment isolation and database fallback; no private responses or signed URLs.
- Sentry: allowlisted diagnostics only, no personal data or replay; verify actual ingestion and sanitizer in preview.
- UptimeRobot: external production root and API checks; independently verify alerts.
- Firebase: official icon, optional invitation, per-device and session isolation, opt-in job/contract alerts and inbox events. Rotate the exposed key, review migrations, configure private dispatch and secure scheduler, and verify real-device receipt before enabling.
- SMS/Twilio postponed; retain contact fields without phone OTP. Analytics remains internal to Control Centre.
- Geoapify and Paystack are future integrations; R2 optional.

## Release gates
1. npm ci, provider regressions, TypeScript, production build and full regression suite. Resolve lockfile incompatibilities before deployment.
2. Verify runtime provider configuration; never log secrets. Preview lacks production Firebase credentials.
3. Review staged SQL, apply only verified migrations and test permissions. Do not send customer alerts during tests.
4. Verify Control Centre compatibility and separately release its validated changes.
5. Verify production quotas, sign-in, recovery, account isolation, messages, publication, moderation, notifications and actual device receipt.
6. Preserve previous production deployment for rollback. Any failed gate blocks release.

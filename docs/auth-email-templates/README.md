# LoadLink authentication email templates

Consistent compact 540px shell, gold accent, centered light/dark logos, inline styles and actual Supabase authentication variables. In clients with dark-mode CSS support the dark logo is selected; Gmail clients may ignore dark-mode CSS and use the light-logo fallback. No SMTP provider or authentication requirements are changed.

- confirmation.html — Subject: Verify your LoadLink email
- confirmation-otp-only-after-deploy.html — Subject: Verify your LoadLink email
- magic-link.html — Subject: Your LoadLink verification code
- reauthentication.html — Subject: Your LoadLink security verification code
- recovery.html — Subject: Reset your LoadLink password
- recovery-code-and-link-after-deploy.html — Subject: Reset your LoadLink password
- password-changed.html — Subject: Your LoadLink password was changed

Paste the relevant HTML into Supabase Auth > Email Templates. Keep existing SMTP settings and use the link/code variant appropriate to the live flow. The OTP-only and recovery-code-and-link variants require tested application-side support. Hosted templates do **not** automatically update when repository files are committed.

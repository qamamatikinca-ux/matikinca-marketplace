# LoadLink authentication emails

Original Email Centre layout, copied from Control Centre `lib/marketingEmailTemplates.ts` at `3834d5005f0e5c73c8eb05777400f081d47e183c`. Original logos, 540px layout, colours, typography, dark-mode CSS, black button and footer retained. Only message text, authentication link/code and security eyebrow change. No promotional material.

- recovery.html — Subject: Reset your LoadLink password
- confirmation.html — Subject: Verify your LoadLink email
- magic-link.html — Subject: Your LoadLink verification code
- password-changed.html — Subject: Your LoadLink password was changed
- reauthentication.html — Subject: Your LoadLink security verification code

Paste each HTML body into the corresponding Supabase Auth email template. Keep the existing SMTP configuration. Recovery retains `{{ .ConfirmationURL }}` for compatibility with the current live reset flow. Do not enable new authorization enforcement before deployment and testing. Password-change notification is a separate toggle. No hosted templates have been changed by this commit.

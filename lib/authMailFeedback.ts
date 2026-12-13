// Provider-neutral, deliberately non-enumerating messages for email delivery.
export const recoveryAccepted = "If you have a LoadLink account with this email, check your inbox and spam folder for a reset link.";
export const confirmationAccepted = "If your LoadLink account still needs confirmation, check your inbox and spam folder.";
export function mailErrorMessage(error: unknown, purpose: "recovery" | "confirmation" | "pin") {
  const record = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const code = String(record.code || "").toLowerCase();
  const status = Number(record.status || 0);
  if (code === "captcha_failed") return "The security check expired. Complete it again.";
  if (status === 429 || /rate_limit|over_email_send/.test(code)) return "Too many requests. Please try again in a few minutes.";
  // Never expose provider messages, addresses or account existence to an unauthenticated caller.
  if (status >= 500 || code === "unexpected_failure" || code === "email_address_invalid" && status >= 500) return "LoadLink's email service is temporarily unavailable. Try again later or use Google sign-in if your account is connected.";
  if (/user_not_found|email_not_found|email_not_confirmed|otp_disabled|signup_disabled/.test(code)) return purpose === "recovery" ? recoveryAccepted : purpose === "confirmation" ? confirmationAccepted : "Recovery is unavailable for this sign-in. Return to sign in.";
  return "The email request could not be completed. Complete the security check and try again.";
}

export const googleOAuthErrors: Record<string, string> = {
  cancelled: "Google authentication was cancelled. You can try again whenever you're ready.",
  session_expired: "Your session expired. Please try again.",
  state_expired: "The Google authentication request expired. Please try again.",
  invalid_state: "The Google authentication request could not be verified. Please try again.",
  expired_code: "The Google authorization expired. Please try again.",
  unverified_email: "Google authentication requires a verified email address.",
  account_link_conflict: "An account already uses this email. Sign in with that account first; accounts are not automatically linked.",
  account_unavailable: "This account cannot sign in right now. Contact support if you need help.",
  google_profile_unavailable: "Google did not provide the required profile information.",
  google_failed: "Google authentication could not be completed. Please try again.",
  oauth_not_configured: "Google authentication is not configured yet.",
  invalid_callback: "Google authentication could not be verified. Please try again.",
};

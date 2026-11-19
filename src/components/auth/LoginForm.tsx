"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { AccountTypeSelector } from "@/components/auth/AccountTypeSelector";
import { Alert, Button, FormField, FormSummary, PasswordInput } from "@/components/shared/controls";
import type { AccountRole, ApiSuccess, IdentityDto } from "@/shared/api";
import { apiRequest } from "@/shared/api-client";
import { useApiRequest } from "@/shared/use-api-request";

const oauthErrors: Record<string, string> = {
  cancelled: "Google sign-in was cancelled. You can try again whenever you're ready.",
  session_expired: "Your session expired. Please sign in again.",
  state_expired: "The Google sign-in request expired. Please try again.",
  invalid_state: "The Google sign-in request could not be verified. Please try again.",
  expired_code: "The Google authorization expired. Please try again.",
  unverified_email: "Google sign-in requires a verified email address.",
  account_link_conflict: "An account already uses this email. Sign in with that account first; accounts are not automatically linked.",
  account_unavailable: "This account cannot sign in right now. Contact support if you need help.",
  google_profile_unavailable: "Google did not provide the required profile information.",
  google_failed: "Google sign-in could not be completed. Please try again.",
  oauth_not_configured: "Google sign-in is not configured yet.",
  invalid_callback: "Google sign-in could not be verified. Please try again.",
};

export function LoginForm() {
  const [role, setRole] = useState<AccountRole>("INTERN");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const request = useApiRequest<ApiSuccess<IdentityDto>>();

  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    setOauthError(code ? oauthErrors[code] ?? "Sign-in could not be completed. Please try again." : null);
    const query = new URLSearchParams(window.location.search);
    if (query.get("verified") === "1") setSuccessMessage("Email verified. You can now sign in.");
    if (query.get("reset") === "1") setSuccessMessage("Password reset. Sign in with your new password.");
  }, []);

  useEffect(() => {
    if (request.error?.code === "EMAIL_NOT_VERIFIED") window.location.assign("/verify-email");
  }, [request.error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    request.clearError();
    setOauthError(null);
    const currentUser = await request.run(async () => {
      await apiRequest<IdentityDto>("/api/v1/auth/login", {
        method: "POST",
        body: { email, password },
      });
      return apiRequest<IdentityDto>("/api/v1/auth/me");
    });
    if (currentUser) {
      window.location.assign(currentUser.data.role === "INTERN" ? "/intern" : "/instructor");
    }
  }

  return (
    <div className="mt-4 space-y-3">
      {oauthError && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">{oauthError}</div>}
      {successMessage && <Alert>{successMessage}</Alert>}
      <AccountTypeSelector compact role={role} onChange={setRole} />

      <form className="space-y-3" onSubmit={submit}>
        <FormField id="login-email" label="Email Address" required>
          <div className="relative">
            <svg aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
              <rect height="15" rx="2" width="18" x="3" y="4.5" />
              <path d="m4 6 8 6 8-6" />
            </svg>
            <input
              autoComplete="email"
              className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-base text-slate-950 shadow-sm placeholder:text-slate-500 focus-visible:border-blue-600"
              id="login-email"
              maxLength={254}
              name="email"
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
              type="email"
              value={email}
            />
          </div>
        </FormField>
        <PasswordInput
          autoComplete="current-password"
          className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-10 text-base text-slate-950 shadow-sm placeholder:text-slate-500 focus-visible:border-blue-600"
          id="login-password"
          label="Account Password"
          leadingIcon={(
            <svg className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
              <rect height="10" rx="2" width="16" x="4" y="10" />
              <path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v2" />
            </svg>
          )}
          maxLength={128}
          name="password"
          onChange={(event) => setPassword(event.target.value)}
          required
          value={password}
        />
        {request.error?.code === "EMAIL_NOT_VERIFIED" ? (
          <Alert error>
            <p>Verify your email before signing in. <Link className="font-semibold underline" href="/verify-email">Verify email</Link></p>
          </Alert>
        ) : request.formError && <FormSummary message={request.formError} requestId={request.requestId} />}
        <p className="text-right text-sm">
          <Link className="font-semibold text-blue-800 underline" href="/forgot-password">Forgot password?</Link>
        </p>
        <Button className="w-full" loading={request.pending} type="submit">
          Sign in
        </Button>
      </form>

      <div className="space-y-3">
        <div className="flex items-center gap-3 text-[10px] font-medium uppercase tracking-wide text-slate-400">
          <span className="h-px flex-1 bg-slate-200" />
          Or continue with
          <span className="h-px flex-1 bg-slate-200" />
        </div>
        <a
          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          href={`/api/v1/auth/google?role=${role}`}
        >
          <span aria-hidden="true" className="text-sm font-bold text-blue-600">G</span>
          Sign in with Google
        </a>
      </div>

      <p className="ui-card-description text-center text-slate-600">
        Don’t have an account?{" "}
        <Link className="font-semibold text-blue-800 underline underline-offset-2" href="/register">
          Register as an Intern or Instructor
        </Link>
      </p>
    </div>
  );
}

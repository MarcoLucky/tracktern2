"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Alert, Button, FormSummary, Input, PasswordInput } from "@/components/shared/controls";
import { Dialog } from "@/components/shared/dialog";
import { googleOAuthErrors } from "@/components/auth/googleOAuthErrors";
import type { AccountProfileDto, ApiSuccess, IdentityDto } from "@/shared/api";
import { apiRequest } from "@/shared/api-client";
import { useApiRequest } from "@/shared/use-api-request";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";

export function LoginForm() {
  const [hydrated, setHydrated] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [oauthError, setOauthError] = useState<string | null>(null);
  const [registerRequired, setRegisterRequired] = useState(false);
  const [successMessage, setSuccessMessage] = useAutoDismissMessage();
  const request = useApiRequest<ApiSuccess<IdentityDto>>();

  useEffect(() => {
    setHydrated(true);
    const query = new URLSearchParams(window.location.search);
    const errorCode = query.get("error");
    if (errorCode === "account_not_registered") setRegisterRequired(true);
    else if (errorCode) setOauthError(googleOAuthErrors[errorCode] ?? "Google sign-in could not be completed. Please try again.");
    if (query.get("verified") === "1") setSuccessMessage("Email verified. You can now sign in.");
    if (query.get("reset") === "1") setSuccessMessage("Password reset. Sign in with your new password.");
    if (query.get("notice") === "email-changed") setSuccessMessage("Your login email was changed. Sign in with your new email.");
    if (query.get("notice") === "password-changed") setSuccessMessage("Your password was changed. Sign in with your new password.");
  }, []);

  useEffect(() => {
    if (request.error?.code === "EMAIL_NOT_VERIFIED") window.location.assign("/verify-email");
  }, [request.error]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    request.clearError();
    const currentUser = await request.run(async () => {
      await apiRequest<IdentityDto>("/api/v1/auth/login", {
        method: "POST",
        body: { email, password },
      });
      return apiRequest<AccountProfileDto>("/api/v1/auth/me");
    });
    if (currentUser) {
      window.location.assign(currentUser.data.role === "INTERN" ? "/intern" : "/instructor");
    }
  }

  const formError = request.error?.code === "INVALID_CREDENTIALS"
    ? "Email or password is incorrect."
    : request.formError;

  return (
    <div className="mt-4 space-y-3">
      {successMessage && <Alert>{successMessage}</Alert>}
      {oauthError && <Alert error>{oauthError}</Alert>}

      <form className="space-y-3" method="post" onSubmit={submit}>
        <Input
          autoComplete="email"
          error={request.fieldErrors.email}
          label="Email Address"
          leadingIcon={(
            <svg className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
              <rect height="15" rx="2" width="18" x="3" y="4.5" />
              <path d="m4 6 8 6 8-6" />
            </svg>
          )}
          maxLength={254}
          name="email"
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          required
          type="email"
          value={email}
        />
        <PasswordInput
          autoComplete="current-password"
          className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-10 text-base text-slate-950 shadow-sm placeholder:text-slate-500 focus-visible:border-blue-600"
          id="login-password"
          error={request.fieldErrors.password}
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
        ) : formError && <FormSummary message={formError} />}
        <p className="text-right text-sm">
          <Link className="font-semibold text-blue-800 underline" href="/forgot-password">Forgot password?</Link>
        </p>
        <Button className="w-full" disabled={!hydrated} loading={request.pending} type="submit">
          Sign in
        </Button>
      </form>

      <div className="space-y-3">
        <div className="flex items-center gap-3 text-[10px] font-medium uppercase tracking-wide text-slate-600">
          <span className="h-px flex-1 bg-slate-200" />
          Or continue with
          <span className="h-px flex-1 bg-slate-200" />
        </div>
        <a
          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
          href="/api/v1/auth/google?intent=login"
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

      <Dialog
        open={registerRequired}
        title="Google account not registered"
        description="This Google account does not have a TernSkool account yet. Register before signing in with Google."
        onClose={() => setRegisterRequired(false)}
        actions={(
          <>
            <Button variant="secondary" onClick={() => setRegisterRequired(false)}>Close</Button>
            <Button onClick={() => window.location.assign("/register")}>Register now</Button>
          </>
        )}
      />
    </div>
  );
}

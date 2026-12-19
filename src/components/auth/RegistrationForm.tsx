"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button, FormSummary, Input, PasswordInput } from "@/components/shared/controls";
import { AccountTypeSelector } from "@/components/auth/AccountTypeSelector";
import { googleOAuthErrors } from "@/components/auth/googleOAuthErrors";
import type {
  ApiSuccess,
  InstructorRegistrationResponse,
  InternRegistrationResponse,
} from "@/shared/api";
import { apiRequest } from "@/shared/api-client";
import { useApiRequest } from "@/shared/use-api-request";

type AccountType = "INTERN" | "INSTRUCTOR";
type RegistrationResult = InternRegistrationResponse | InstructorRegistrationResponse;

const emailIcon = (
  <svg className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
    <rect height="15" rx="2" width="18" x="3" y="4.5" />
    <path d="m4 6 8 6 8-6" />
  </svg>
);
const passwordIcon = (
  <svg className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 24 24">
    <rect height="10" rx="2" width="16" x="4" y="10" />
    <path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v2" />
  </svg>
);

export function RegistrationForm() {
  const [hydrated, setHydrated] = useState(false);
  const [accountType, setAccountType] = useState<AccountType>("INTERN");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localConfirmError, setLocalConfirmError] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const request = useApiRequest<ApiSuccess<RegistrationResult>>();

  useEffect(() => {
    setHydrated(true);
    const code = new URLSearchParams(window.location.search).get("error");
    setOauthError(code ? googleOAuthErrors[code] ?? "Google registration could not be completed. Please try again." : null);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalConfirmError(null);
    request.clearError();
    if (password !== confirmPassword) {
      setLocalConfirmError("Passwords do not match.");
      return;
    }

    const path = accountType === "INTERN"
      ? "/api/v1/auth/register/intern"
      : "/api/v1/auth/register/instructor";
    const response = await request.run(() => apiRequest<RegistrationResult>(path, {
      method: "POST",
      body: { firstName, lastName, email, password, confirmPassword },
    }));
    if (response) {
      window.location.assign("/verify-email");
    }
  }

  const fieldErrors = request.fieldErrors;
  const confirmError = localConfirmError ?? fieldErrors.confirmPassword;

  return (
    <form className="mt-4 space-y-3" method="post" onSubmit={submit}>
      {oauthError && <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">{oauthError}</div>}
      <AccountTypeSelector
        compact
        role={accountType}
        onChange={(value) => {
          setAccountType(value);
          request.clearError();
        }}
      />

      <div className="grid gap-2.5 sm:grid-cols-2">
        <Input
          autoComplete="given-name"
          error={fieldErrors.firstName}
          label="First Name"
          maxLength={100}
          name="firstName"
          onChange={(event) => setFirstName(event.target.value)}
          placeholder="e.g., Maria"
          required
          value={firstName}
        />
        <Input
          autoComplete="family-name"
          error={fieldErrors.lastName}
          label="Last Name"
          maxLength={100}
          name="lastName"
          onChange={(event) => setLastName(event.target.value)}
          placeholder="e.g., Santos"
          required
          value={lastName}
        />
      </div>
      <Input
        autoComplete="email"
        error={fieldErrors.email}
        label="Email"
        leadingIcon={emailIcon}
        maxLength={254}
        name="email"
        onChange={(event) => setEmail(event.target.value)}
        placeholder="you@example.com"
        required
        type="email"
        value={email}
      />
      <PasswordInput
        autoComplete="new-password"
        error={fieldErrors.password}
        hint="Use at least 12 characters. Avoid common passwords."
        label="Password"
        leadingIcon={passwordIcon}
        maxLength={128}
        minLength={12}
        name="password"
        onChange={(event) => setPassword(event.target.value)}
        required
        value={password}
      />
      <PasswordInput
        autoComplete="new-password"
        error={confirmError}
        label="Confirm Password"
        leadingIcon={passwordIcon}
        maxLength={128}
        minLength={12}
        name="confirmPassword"
        onChange={(event) => {
          setConfirmPassword(event.target.value);
          setLocalConfirmError(null);
        }}
        required
        value={confirmPassword}
      />
      {request.formError && <FormSummary message={request.formError} />}
      <Button className="w-full" disabled={!hydrated} loading={request.pending} type="submit">
        Create account
      </Button>
      <div className="space-y-3">
        <div className="flex items-center gap-3 text-[10px] font-medium uppercase tracking-wide text-slate-600">
          <span className="h-px flex-1 bg-slate-200" />
          Or register with
          <span className="h-px flex-1 bg-slate-200" />
        </div>
        {([
          ["INTERN", "Register as Intern with Google"],
          ["INSTRUCTOR", "Register as Instructor with Google"],
        ] as const).map(([role, label]) => (
          <a
            key={role}
            className="flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 shadow-sm transition-colors hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600"
            href={`/api/v1/auth/google?intent=register&role=${role}`}
          >
            <span aria-hidden="true" className="text-sm font-bold text-blue-600">G</span>
            {label}
          </a>
        ))}
      </div>
      <p className="ui-card-description text-center text-slate-600">
        Already have an account?{" "}
        <Link className="font-semibold text-blue-700 underline underline-offset-2" href="/login">Sign in</Link>
      </p>
      <p className="ui-card-description text-center text-slate-600">
        Forgot your password?{" "}
        <Link className="font-semibold text-blue-700 underline underline-offset-2" href="/forgot-password">Click Here</Link>
      </p>
      <p className="ui-card-description text-center text-slate-600">
        By creating an account, you agree to the{" "}
        <Link className="font-semibold text-blue-700 underline underline-offset-2" href="/terms">Terms of Service</Link>
        {" "}and acknowledge the{" "}
        <Link className="font-semibold text-blue-700 underline underline-offset-2" href="/privacy">Privacy Policy</Link>.
      </p>
    </form>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Button, FormSummary, Input, PasswordInput } from "@/components/shared/controls";
import { AccountTypeSelector } from "@/components/auth/AccountTypeSelector";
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
  const [accountType, setAccountType] = useState<AccountType>("INTERN");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localConfirmError, setLocalConfirmError] = useState<string | null>(null);
  const request = useApiRequest<ApiSuccess<RegistrationResult>>();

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
      window.location.assign("/login");
    }
  }

  const fieldErrors = request.fieldErrors;
  const confirmError = localConfirmError ?? fieldErrors.confirmPassword;

  return (
    <form className="mt-4 space-y-3" onSubmit={submit}>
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
      {request.formError && <FormSummary message={request.formError} requestId={request.requestId} />}
      <Button className="w-full" loading={request.pending} type="submit">
        <span className="inline-flex items-center gap-2">
          Create account
          <svg aria-hidden="true" className="size-3.5" fill="none" viewBox="0 0 16 16">
            <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" />
          </svg>
        </span>
      </Button>
      <p className="ui-card-description text-center text-slate-600">
        Already have an account?{" "}
        <Link className="font-semibold text-blue-700 underline underline-offset-2" href="/login">Sign in</Link>
      </p>
    </form>
  );
}

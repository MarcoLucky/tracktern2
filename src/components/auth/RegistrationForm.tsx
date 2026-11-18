"use client";

import { useState, type FormEvent } from "react";
import { Alert, Button, FormSummary, Input, PasswordInput } from "@/components/shared/controls";
import type {
  ApiSuccess,
  InstructorRegistrationResponse,
  InternRegistrationResponse,
} from "@/shared/api";
import { apiRequest } from "@/shared/api-client";
import { useApiRequest } from "@/shared/use-api-request";

type AccountType = "INTERN" | "INSTRUCTOR";
type RegistrationResult = InternRegistrationResponse | InstructorRegistrationResponse;

export function RegistrationForm() {
  const [accountType, setAccountType] = useState<AccountType>("INTERN");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localConfirmError, setLocalConfirmError] = useState<string | null>(null);
  const [registered, setRegistered] = useState<RegistrationResult | null>(null);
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
      setRegistered(response.data);
      setPassword("");
      setConfirmPassword("");
    }
  }

  if (registered?.role === "INTERN") {
    return (
      <div className="mt-5">
        <Alert>
          <h2 className="font-semibold">Intern account created</h2>
          <p className="mt-1 text-sm">Your Intern ID is:</p>
          <output
            aria-label="Intern ID"
            className="mt-2 block font-mono text-3xl font-bold tabular-nums tracking-wider text-blue-800"
            data-testid="intern-id"
          >
            {registered.internCode}
          </output>
          <p className="mt-2 text-sm">Keep this ID as your account identifier.</p>
        </Alert>
      </div>
    );
  }

  if (registered?.role === "INSTRUCTOR") {
    return (
      <div className="mt-5">
        <Alert>
          <h2 className="font-semibold">Instructor account created</h2>
          <p className="mt-1 text-sm">Email verification will be part of the upcoming sign-in flow.</p>
        </Alert>
      </div>
    );
  }

  const fieldErrors = request.fieldErrors;
  const confirmError = localConfirmError ?? fieldErrors.confirmPassword;

  return (
    <form className="mt-5 space-y-4" onSubmit={submit}>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-900">Account Type</legend>
        <div className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-300">
          {([
            ["INTERN", "Intern"],
            ["INSTRUCTOR", "Instructor"],
          ] as const).map(([value, label]) => (
            <label key={value} className="cursor-pointer">
              <input
                checked={accountType === value}
                className="peer sr-only"
                name="accountType"
                onChange={() => {
                  setAccountType(value);
                  request.clearError();
                }}
                type="radio"
                value={value}
              />
              <span className="flex min-h-11 items-center justify-center px-3 text-sm font-semibold text-slate-700 transition-colors peer-checked:bg-blue-600 peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-blue-600">
                {label}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          autoComplete="given-name"
          error={fieldErrors.firstName}
          label="First Name"
          maxLength={100}
          name="firstName"
          onChange={(event) => setFirstName(event.target.value)}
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
          required
          value={lastName}
        />
      </div>
      <Input
        autoComplete="email"
        error={fieldErrors.email}
        label="Email"
        maxLength={254}
        name="email"
        onChange={(event) => setEmail(event.target.value)}
        required
        type="email"
        value={email}
      />
      <PasswordInput
        autoComplete="new-password"
        error={fieldErrors.password}
        label="Password"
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
        Create account
      </Button>
    </form>
  );
}

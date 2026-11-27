"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { Alert, Button, FormSummary, Input, PasswordInput } from "@/components/shared/controls";
import { apiRequest } from "@/shared/api-client";
import { useApiRequest } from "@/shared/use-api-request";
import type { ApiSuccess } from "@/shared/api";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";

type Step = "request" | "code" | "password";

export function RecoveryFlow({ mode }: { mode: "verification" | "recovery" }) {
  const [step, setStep] = useState<Step>(mode === "verification" ? "code" : "request");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [localError, setLocalError] = useState("");
  const [notice, setNotice] = useAutoDismissMessage(mode === "verification"
    ? "Enter the code from your verification email. If it has not arrived, request another code."
    : "");
  const [cooldown, setCooldown] = useState(0);
  const [ready, setReady] = useState(false);
  const request = useApiRequest<ApiSuccess<unknown>>();

  useEffect(() => { setReady(true); }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function sendCode() {
    setLocalError("");
    const path = mode === "verification" ? "/api/v1/auth/email-verification/resend" : "/api/v1/auth/password/forgot";
    const response = await request.run(() => apiRequest(path, {
      method: "POST", ...(mode === "recovery" ? { body: { email } } : {}),
    }));
    if (response) {
      setStep("code");
      setCooldown(60);
      setNotice("If the account is eligible, a code may arrive by email. Check spam or request another code later.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    request.clearError();
    setLocalError("");
    if (step === "request") {
      await sendCode();
      return;
    }
    if (step === "code") {
      const path = mode === "verification" ? "/api/v1/auth/email-verification/confirm" : "/api/v1/auth/password/verify";
      const response = await request.run(() => apiRequest(path, {
        method: "POST", body: mode === "verification" ? { code } : { email, code },
      }));
      if (response) {
        if (mode === "verification") {
          const data = response.data;
          if (data && typeof data === "object" && "role" in data && data.role === "INTERN") window.location.assign("/intern");
          else if (data && typeof data === "object" && "role" in data && data.role === "INSTRUCTOR") window.location.assign("/instructor");
          else setLocalError("Your account was verified, but sign-in could not be completed. Please sign in.");
        }
        else {
          setNotice("");
          setStep("password");
        }
      }
      return;
    }
    if (password !== confirmPassword) {
      setLocalError("Passwords do not match.");
      return;
    }
    const response = await request.run(() => apiRequest("/api/v1/auth/password/reset", {
      method: "POST", body: { email, code, newPassword: password, confirmPassword },
    }));
    if (response) window.location.assign("/login?reset=1");
  }

  const message = request.error?.code === "REGISTRATION_EXPIRED"
    ? "Your registration has expired. Please register again."
    : request.error?.code === "OTP_INVALID"
    ? "The code is incorrect or expired, or too many attempts were made. Request a new code and try again."
    : request.formError;

  return (
    <form className="mt-4 space-y-4" onSubmit={submit}>
      {notice && <Alert><p>{notice}</p></Alert>}
      {mode === "recovery" && step !== "password" && (
        <Input label="Email address" name="email" type="email" autoComplete="email" maxLength={254}
          required disabled={!ready} value={email} onChange={(event) => setEmail(event.target.value)} />
      )}
      {step === "code" && (
        <Input label="Verification code" name="code" inputMode="numeric" autoComplete="one-time-code"
          pattern="[0-9]{8}" maxLength={8} required disabled={!ready} value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 8))}
          hint="Enter the 8-digit code. Codes expire after 10 minutes." />
      )}
      {step === "password" && (
        <>
          <PasswordInput label="New password" name="newPassword" autoComplete="new-password" minLength={12}
            maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)}
            error={request.fieldErrors.newPassword} hint="Use at least 12 characters. Avoid common passwords." />
          <PasswordInput label="Confirm password" name="confirmPassword" autoComplete="new-password" minLength={12}
            maxLength={128} required value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)}
            error={localError || request.fieldErrors.confirmPassword} />
        </>
      )}
      {message && <FormSummary message={message} requestId={request.requestId} />}
      <Button className="w-full" loading={request.pending} disabled={!ready} type="submit">
        {step === "request" ? "Request code" : step === "code" ? "Verify code" : "Reset password"}
      </Button>
      {step === "code" && (
        <Button type="button" variant="secondary" className="w-full" disabled={!ready || cooldown > 0 || request.pending}
          onClick={() => {
            if (mode === "recovery" && (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
              setLocalError("Enter a valid email address before requesting a code.");
              return;
            }
            void sendCode();
          }}>
          {cooldown > 0 ? `Request another code in ${cooldown}s` : "Resend code"}
        </Button>
      )}
      {localError && step !== "password" && <p role="alert" className="text-sm text-red-700">{localError}</p>}
      <p className="text-sm text-slate-600">
        Need help receiving a code? Check your email address and connection, then try again or contact your coordinator.
      </p>
      <p className="text-sm"><Link className="font-semibold text-blue-800 underline" href="/login">Return to sign in</Link></p>
      {mode === "verification" && (
        <p className="text-sm"><Link className="font-semibold text-blue-800 underline" href="/register">Start registration again</Link></p>
      )}
    </form>
  );
}

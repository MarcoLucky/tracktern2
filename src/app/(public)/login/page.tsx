import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Card } from "@/components/shared/controls";
import { LoginIntro } from "@/components/auth/LoginIntro";
import { LoginForm } from "@/components/auth/LoginForm";
import { resolveSession } from "@/server/auth/session";

export const metadata: Metadata = {
  title: "Login | Ternify",
  description: "Sign in to your Ternify Intern or Instructor account.",
};

export default async function LoginPage() {
  const requestHeaders = await headers();
  const actor = await resolveSession(requestHeaders.get("cookie"), env);
  if (actor) redirect(actor.role === "INTERN" ? "/intern" : "/instructor");

  return (
    <div className="mx-auto grid max-w-7xl gap-4 py-4 sm:gap-6 sm:py-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(28rem,.88fr)] lg:items-center">
      <LoginIntro />

      <section aria-labelledby="login-form-title" className="mx-auto w-full max-w-xl min-w-0 lg:mx-0">
        <Card>
          <h1 id="login-form-title" className="ui-heading-2 text-center text-slate-950">
            Sign In your Account
          </h1>
          <p className="ui-description mt-1 text-slate-600">
            Access your internship workspace to review training activity and reports.
          </p>
          <LoginForm />
        </Card>
      </section>
    </div>
  );
}

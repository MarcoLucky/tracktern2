import type { Metadata } from "next";
import Image from "next/image";
import { env } from "cloudflare:workers";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Card } from "@/components/shared/controls";
import { LoginForm } from "@/components/auth/LoginForm";
import { resolveSession } from "@/server/auth/session";

export const metadata: Metadata = {
  title: "Login | Ternify",
  description: "Sign in to your Ternify Intern or Instructor account.",
};

function FeatureIcon({ kind }: { kind: "clock" | "journal" | "shield" }) {
  const paths = {
    clock: (
      <>
        <circle cx="12" cy="13" r="8" />
        <path d="M12 9v4l2.5 1.5M9 2h6m-3 0v3" />
      </>
    ),
    journal: (
      <>
        <path d="M5 4.5A2.5 2.5 0 0 1 7.5 2H20v17H7.5A2.5 2.5 0 0 0 5 21.5z" />
        <path d="M5 4.5v17M9 7h7m-7 4h7" />
      </>
    ),
    shield: (
      <>
        <path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11" />
        <path d="m9 12 2 2 4-4" />
      </>
    ),
  };
  return (
    <svg aria-hidden="true" className="size-3.5" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24">
      {paths[kind]}
    </svg>
  );
}

export default async function LoginPage() {
  const requestHeaders = await headers();
  const actor = await resolveSession(requestHeaders.get("cookie"), env);
  if (actor) redirect(actor.role === "INTERN" ? "/intern" : "/instructor");

  return (
    <div className="mx-auto grid max-w-7xl gap-4 py-4 sm:gap-6 sm:py-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(28rem,.88fr)] lg:items-center">
      <section aria-labelledby="login-intro-title" className="hidden min-w-0 space-y-3 lg:block">
        <div>
          <h2 id="login-intro-title" className="ui-heading-2 max-w-3xl text-slate-950">
            Seamless Daily Internship Attendance &amp; Task Submissions.
          </h2>
          <p className="ui-description mt-2 max-w-3xl text-slate-600">
            Log your training hours, submit journals, and follow your milestones in one place.
          </p>
        </div>
        <div className="overflow-hidden border border-slate-200 bg-white p-2 sm:p-3">
          <Image
            src="/images/login-page.webp"
            alt="An Intern and Instructor reviewing progress together."
            width={512}
            height={279}
            sizes="(min-width: 1024px) 58vw, 100vw"
            priority
            className="mx-auto max-h-[22rem] w-full object-contain"
          />
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <FeatureCard icon={<FeatureIcon kind="clock" />} title="Accurate Attendance" description="Attendance records use trusted server time." />
          <FeatureCard icon={<FeatureIcon kind="journal" />} title="Activity Journals" description="Keep Internship activity updates organized." />
          <FeatureCard icon={<FeatureIcon kind="shield" />} title="Verified Access" description="Your account role is checked securely." />
        </div>
      </section>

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

function FeatureCard({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <article className="ui-card min-w-0">
      <span className="flex size-8 items-center justify-center bg-blue-50 text-blue-700">{icon}</span>
      <h3 className="ui-heading-3 mt-3 text-slate-950">{title}</h3>
      <p className="ui-card-description mt-2 text-slate-600">{description}</p>
    </article>
  );
}

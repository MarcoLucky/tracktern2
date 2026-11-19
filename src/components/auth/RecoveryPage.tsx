import Image from "next/image";
import { Card } from "@/components/shared/controls";
import { RecoveryFlow } from "./RecoveryFlow";

export function RecoveryPage({ mode }: { mode: "verification" | "recovery" }) {
  const verification = mode === "verification";
  return (
    <div className="mx-auto grid max-w-7xl gap-4 py-4 sm:gap-6 sm:py-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(28rem,.88fr)] lg:items-center">
      <section className="hidden min-w-0 space-y-3 lg:block">
        <h2 className="ui-heading-2 text-slate-950">{verification ? "Verify your email address." : "Reset your Ternify password."}</h2>
        <p className="ui-description text-slate-600">
          {verification ? "Confirm your email to start using your OJT workspace." : "Use your registered email to regain access to your OJT workspace."}
        </p>
        <div className="overflow-hidden border border-slate-200 bg-white p-3">
          <Image
            src={verification ? "/images/login-page.webp" : "/images/forgot-password.webp"}
            alt={verification
              ? "An intern and instructor reviewing a dashboard together."
              : "Two colleagues reviewing an internship tracking dashboard together."}
            width={512}
            height={279}
            sizes="(min-width: 1024px) 58vw, 100vw"
            className="mx-auto max-h-[22rem] w-full object-contain"
          />
        </div>
      </section>
      <section className="mx-auto w-full max-w-xl min-w-0 lg:mx-0">
        <Card>
          <h1 className="ui-heading-1 text-slate-950">{verification ? "Verify your email" : "Forgot password"}</h1>
          <p className="ui-description mt-1 text-slate-600">
            {verification ? "Confirm your Intern or Instructor account." : "Request a code, verify it, and choose a new password."}
          </p>
          <RecoveryFlow mode={mode} />
        </Card>
      </section>
    </div>
  );
}

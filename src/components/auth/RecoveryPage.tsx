import { Card } from "@/components/shared/controls";
import { LoginIntro } from "./LoginIntro";
import { RecoveryFlow } from "./RecoveryFlow";

export function RecoveryPage({ mode }: { mode: "verification" | "recovery" }) {
  const verification = mode === "verification";
  return (
    <div className={`mx-auto grid max-w-7xl gap-4 py-4 sm:gap-6 sm:py-6 ${verification
      ? "lg:grid-cols-[minmax(0,1.2fr)_minmax(28rem,.88fr)] lg:items-center"
      : "place-items-center"
    }`}>
      {verification && <LoginIntro />}
      <section className={`mx-auto w-full max-w-xl min-w-0 ${verification ? "lg:mx-0" : ""}`}>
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

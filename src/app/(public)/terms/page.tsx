import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service | TernSkool",
  description: "Terms for using TernSkool's practicum and internship workspaces.",
};

export default function TermsPage() {
  return (
    <article className="mx-auto w-full max-w-3xl space-y-8 py-10 text-slate-700 sm:py-14">
      <header className="space-y-3 border-b border-slate-200 pb-6">
        
        <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Terms of Service</h1>
        
        <p>These terms describe how you may use TernSkool to manage internship and practicum activity.</p>
      </header>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">Accounts and permitted use</h2>
        <p>
          Use your own account, provide accurate information, and keep your credentials private. Use the service only for
          authorized training, classroom, attendance, report, and review activities. Do not access another person&apos;s
          records without permission, submit false attendance or reports, or upload content that violates others&apos; rights.
        </p>
        <p>
          Interns and instructors have different permissions. Your school, training organization, or coordinator may
          establish additional requirements for attendance, submissions, and records. TernSkool does not replace those rules.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">Your content and records</h2>
        <p>
          You remain responsible for information and files you submit. You allow TernSkool to store, process, display,
          and share them with authorized instructors or coordinators as needed to provide the service and maintain
          practicum records. Review entries before submission. Some finalized records may be retained for training review.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">Google services</h2>
        <p>
          Google sign-in is optional where offered. Connecting Google Drive is a separate choice for eligible interns.
          If you connect Drive, TernSkool may create and use files in your Drive for practicum images. You can disconnect
          it in Intern Settings. Google&apos;s own terms and privacy policy also apply to your Google account and Drive.
          Disconnecting does not remove files already in your Drive or erase reports already submitted to TernSkool.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">Availability and account access</h2>
        <p>
          We may maintain, change, or temporarily interrupt the service to address operational or security issues.
          Access may be restricted when an account is misused or when required by the organization administering the
          practicum. Report suspected account misuse to your instructor or coordinator promptly.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">Privacy, changes, and contact</h2>
        <p>
          Our <Link className="text-blue-700 underline" href="/privacy">Privacy Policy</Link> explains how personal
          information is handled. We may update these terms as the service changes; the effective date above identifies
          this version. For questions, contact the TernSkool operator through your instructor or coordinator.
        </p>
      </section>
    </article>
  );
}

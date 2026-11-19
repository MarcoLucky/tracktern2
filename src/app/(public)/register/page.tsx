import type { Metadata } from "next";
import Image from "next/image";
import { Card } from "@/components/shared/controls";
import { RegistrationForm } from "@/components/auth/RegistrationForm";

export const metadata: Metadata = {
  title: "Register | Ternify",
  description: "Create an Intern or Instructor account.",
};

export default function RegisterPage() {
  return (
    <div className="mx-auto grid max-w-7xl gap-4 py-4 sm:gap-6 sm:py-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(28rem,.88fr)] lg:items-center">
      <section aria-labelledby="registration-intro" className="hidden min-w-0 space-y-3 lg:block">
        <div>
          <h2 id="registration-intro" className="ui-heading-2 max-w-3xl text-slate-950">
            Start Your Internship Journey with Ternify.
          </h2>
          <p className="ui-description mt-2 max-w-3xl text-slate-600">
            Track attendance, accomplishment reports, required OJT hours, and supervisor coordination in one place.
          </p>
        </div>
        <div className="overflow-hidden border border-slate-200 bg-white p-2 sm:p-3">
          <Image
            src="/images/registration-page.webp"
            alt="An Intern and Instructor reviewing internship progress together."
            width={640}
            height={640}
            sizes="(min-width: 1024px) 58vw, 100vw"
            priority
            className="mx-auto max-h-[22rem] w-full object-contain"
          />
        </div>
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <FeatureCard icon={<ClockIcon />} title="Accurate Attendance" description="Log daily time in and out with clear records." />
          <FeatureCard icon={<DocumentIcon />} title="Activity Journals" description="Keep daily logs and weekly reports together." />
          <FeatureCard icon={<ProgressIcon />} title="Real-time Progress" description="Track required hours and internship progress." />
        </div>
      </section>

      <section aria-labelledby="registration-title" className="mx-auto w-full max-w-2xl min-w-0 lg:mx-0">
        <Card>
          <h1 id="registration-title" className="ui-heading-2 text-center text-slate-950">
            Create your account
          </h1>
          <p className="ui-description mt-1 text-slate-600">
            Enter your details to get started with Ternify.
          </p>
          <RegistrationForm />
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

function ClockIcon() {
  return (
    <svg aria-hidden="true" className="size-3.5" fill="none" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 4.8V8l2.2 1.3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.3" />
    </svg>
  );
}

function DocumentIcon() {
  return (
    <svg aria-hidden="true" className="size-3.5" fill="none" viewBox="0 0 16 16">
      <path d="M4 2.5h5l3 3v8H4v-11Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.3" />
      <path d="M9 2.8v3h2.7M6 8h4M6 10.5h4" stroke="currentColor" strokeLinecap="round" strokeWidth="1.2" />
    </svg>
  );
}

function ProgressIcon() {
  return (
    <svg aria-hidden="true" className="size-3.5" fill="none" viewBox="0 0 16 16">
      <path d="M2.5 13.5h11M4 11V8.5M8 11V5M12 11V2.5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.4" />
      <path d="m3.3 6.2 3.4-2.1 3.1 1.1 3.1-3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.2" />
    </svg>
  );
}

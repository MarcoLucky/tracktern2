import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

type FeatureIconName = "clock" | "journal" | "tasks" | "progress" | "review" | "report";

const iconContent: Record<FeatureIconName, ReactNode> = {
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  journal: (
    <>
      <path d="M6 4.5h12v15H6zM9 8h6M9 12h6M9 16h3" />
      <path d="M4 7v12" />
    </>
  ),
  tasks: (
    <>
      <rect height="16" rx="1.5" width="14" x="5" y="5" />
      <path d="m8 10 1.5 1.5L12 9m-4 6h8" />
    </>
  ),
  progress: (
    <>
      <path d="M4 17.5 9 12l3 2.5 7-8" />
      <path d="M14 6.5h5v5" />
      <path d="M4 20h16" />
    </>
  ),
  review: (
    <>
      <path d="M6 4.5h12v15H6zM9 9h6M9 13h6" />
      <path d="m9 16 1.5 1.5L14 14" />
    </>
  ),
  report: (
    <>
      <path d="M7 3.5h7l4 4v13H7z" />
      <path d="M14 3.5v4h4M10 12h5m-5 3h5m-5 3h3" />
    </>
  ),
};

const features: { title: string; description: string; icon: FeatureIconName }[] = [
  {
    title: "Automated Daily Time Record (DTR)",
    description: "Record daily time-in and time-out, review attendance activity, and request a correction when needed.",
    icon: "clock",
  },
  {
    title: "Accomplishment Reports & Journals",
    description: "Keep daily accomplishments and reflections connected to the work completed during your placement.",
    icon: "journal",
  },
  {
    title: "Practicum Task Management",
    description: "Track assigned practicum work, requirements, submissions, and their review status in one workflow.",
    icon: "tasks",
  },
  {
    title: "Live Progress & Hours Clearance",
    description: "Follow recorded hours and progress against the practicum target throughout the placement.",
    icon: "progress",
  },
  {
    title: "Coordinator Review Queue",
    description: "Bring attendance, reports, and requirement submissions together for instructor review.",
    icon: "review",
  },
  {
    title: "Organized Report Records",
    description: "Keep weekly accomplishments and attendance records together for clear progress checks.",
    icon: "report",
  },
];

const internHighlights = [
  "Record daily attendance from desktop or mobile.",
  "Keep accomplishment reports and submissions organized.",
  "Monitor hours toward the 486-hour practicum target.",
  "Review instructor feedback alongside your records.",
];

const instructorHighlights = [
  "See classroom rosters and intern progress together.",
  "Review daily attendance and correction requests.",
  "Follow accomplishment reports and requirement submissions.",
  "Share feedback and evaluations with clear next steps.",
];

function FeatureIcon({ name }: { name: FeatureIconName }) {
  return (
    <svg
      aria-hidden="true"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.6"
      viewBox="0 0 24 24"
    >
      {iconContent[name]}
    </svg>
  );
}

function CheckItem({ children }: { children: string }) {
  return (
    <li className="ui-card-description flex items-start gap-2 text-slate-700">
      <svg aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-blue-700" fill="none" viewBox="0 0 20 20">
        <path d="m4 10 4 4 8-8" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
      </svg>
      <span>{children}</span>
    </li>
  );
}

export default function Home() {
  return (
    <div className="landing-page mx-auto w-full max-w-7xl">
      <section
        aria-labelledby="hero-title"
        className="grid items-center gap-8 py-8 sm:py-12 md:grid-cols-2 lg:gap-14 lg:py-16"
      >
        <div>
          <h1 className="ui-heading-1 max-w-xl text-slate-950" id="hero-title">
            Streamline Your University Internship &amp; OJT Compliance.
          </h1>
          <p className="ui-description mt-3 max-w-xl text-slate-600">
            Track daily attendance, record accomplishment reports, submit practicum tasks, and follow progress
            with your instructor in one connected platform.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              className="inline-flex items-center gap-2 rounded-sm bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              href="/register"
            >
              Get Started as Intern
              <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 20 20">
                <path d="M3 10h13m-5-5 5 5-5 5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6" />
              </svg>
            </Link>
            <Link
              className="rounded-sm border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-900 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              href="/login"
            >
              Sign In to Portal
            </Link>
          </div>

          <dl className="mt-6 grid grid-cols-3 gap-3 border-t border-slate-200 pt-4 sm:gap-5">
            <div>
              <dt className="font-mono text-[9px] uppercase leading-4 text-slate-500">Standard requirement</dt>
              <dd className="mt-1 text-base font-bold tabular-nums text-slate-950 sm:text-lg">486 Hrs</dd>
              <p className="mt-1 text-xs leading-4 text-slate-500">Hours tracking</p>
            </div>
            <div>
              <dt className="font-mono text-[9px] uppercase leading-4 text-slate-500">Digital records</dt>
              <dd className="mt-1 text-base font-bold tabular-nums text-slate-950 sm:text-lg">Paperless</dd>
              <p className="mt-1 text-xs leading-4 text-slate-500">Reports &amp; journals</p>
            </div>
            <div>
              <dt className="font-mono text-[9px] uppercase leading-4 text-slate-500">Progress view</dt>
              <dd className="mt-1 text-base font-bold tabular-nums text-slate-950 sm:text-lg">Connected</dd>
              <p className="mt-1 text-xs leading-4 text-slate-500">Intern + instructor</p>
            </div>
          </dl>
        </div>

        <div className="flex items-center justify-center border border-slate-200 bg-slate-50 p-3 sm:p-5">
          <Image
            alt="An intern and instructor reviewing progress together"
            className="h-[270px] w-full object-contain sm:h-[360px] lg:h-[420px]"
            height={627}
            priority
            sizes="(min-width: 1024px) 42vw, (min-width: 640px) 70vw, 100vw"
            src="/images/landing page.webp"
            width={630}
          />
        </div>
      </section>

      <section aria-labelledby="capabilities-title" className="py-10 sm:py-14" id="capabilities">
        <div className="grid gap-4 border-b border-slate-300 pb-5 sm:grid-cols-[1.2fr_.8fr] sm:items-end sm:gap-8">
          <div>
            <h2 className="ui-heading-2 text-slate-950" id="capabilities-title">
              Everything Needed for Practicum Success
            </h2>
          </div>
          <p className="ui-description text-slate-600 sm:pb-1">
            Keep time records, academic supervision, practicum tasks, and accomplishment reports together in one
            clear workflow.
          </p>
        </div>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <li
              className="ui-card flex h-full flex-col transition-colors hover:border-blue-200"
              key={feature.title}
            >
              <span className="grid size-8 place-items-center bg-blue-50 text-blue-700">
                <FeatureIcon name={feature.icon} />
              </span>
              <h3 className="ui-heading-3 mt-3 text-slate-950">{feature.title}</h3>
              <p className="ui-card-description mt-2 flex-1 text-slate-600">{feature.description}</p>
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="workflow-title"
        className="-mx-4 bg-slate-100 px-4 py-10 sm:-mx-6 sm:px-6 sm:py-14 lg:-mx-8 lg:px-8"
        id="how-it-works"
      >
        <div className="mx-auto max-w-7xl">
          <div className="text-center">
            <h2 className="ui-heading-2 text-slate-950" id="workflow-title">
              How It Works
            </h2>
            <p className="ui-description mt-2 text-slate-600">
              From first-day setup to progress review, keep each step in a shared, role-aware workflow.
            </p>
          </div>
          <ol className="mt-7 grid gap-3 md:grid-cols-3">
            <li className="ui-card">
              <span className="grid size-7 place-items-center bg-slate-950 font-mono text-xs font-bold text-white">01</span>
              <h3 className="ui-heading-3 mt-3 text-slate-950">Create Your Account</h3>
              <p className="ui-card-description mt-2 text-slate-600">
                Choose Intern or Instructor at signup to open the workspace designed for your role.
              </p>
            </li>
            <li className="ui-card">
              <span className="grid size-7 place-items-center bg-blue-600 font-mono text-xs font-bold text-white">02</span>
              <h3 className="ui-heading-3 mt-3 text-slate-950">Log Attendance &amp; Tasks</h3>
              <p className="ui-card-description mt-2 text-slate-600">
                Record daily attendance, update accomplishments, and submit practicum requirements as you go.
              </p>
            </li>
            <li className="ui-card">
              <span className="grid size-7 place-items-center bg-green-600 font-mono text-xs font-bold text-white">03</span>
              <h3 className="ui-heading-3 mt-3 text-slate-950">Review Progress Together</h3>
              <p className="ui-card-description mt-2 text-slate-600">
                Follow logged hours, report status, and instructor feedback throughout the practicum.
              </p>
            </li>
          </ol>
        </div>
      </section>

      <section aria-labelledby="roles-title" className="py-10 sm:py-14" id="roles">
        <div className="max-w-2xl">
          <h2 className="ui-heading-2 text-slate-950" id="roles-title">
            Tailored for Every Practicum Stakeholder
          </h2>
          <p className="ui-description mt-2 text-slate-600">
            A practical tracking workspace for student trainees and the instructors guiding their progress.
          </p>
        </div>

        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <article className="ui-card flex flex-col">
            <div className="flex items-center gap-3 border-b border-slate-200 pb-3">
              <span className="grid size-9 place-items-center bg-blue-50 text-blue-700">
                <svg aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24">
                  <path d="M4 7h16v13H4zM8 7V4h8v3m-8 5h8m-8 4h5" />
                </svg>
              </span>
              <div>
                <h3 className="ui-heading-3 text-slate-950">For Interns &amp; Student Trainees</h3>
              </div>
            </div>
            <p className="ui-card-description mt-4 text-slate-600">
              Focus on your company assignment while Ternify keeps attendance, reports, and instructor feedback
              organized in one place.
            </p>
            <ul className="mt-4 space-y-3">
              {internHighlights.map((item) => <CheckItem key={item}>{item}</CheckItem>)}
            </ul>
            <div className="mt-5 border-t border-slate-200 pt-3">
              <Link className="text-sm font-semibold text-blue-700 hover:text-blue-900" href="/register">
                Create Trainee Account <span aria-hidden="true">→</span>
              </Link>
            </div>
          </article>

          <article className="ui-card flex flex-col">
            <div className="flex items-center gap-3 border-b border-slate-200 pb-3">
              <span className="grid size-9 place-items-center bg-blue-50 text-blue-700">
                <svg aria-hidden="true" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24">
                  <path d="m3 9 9-5 9 5-9 5-9-5Zm4 2.5v5c3 2.5 7 2.5 10 0v-5M21 9v6" />
                </svg>
              </span>
              <div>
                <h3 className="ui-heading-3 text-slate-950">For OJT Instructors &amp; Advisers</h3>
              </div>
            </div>
            <p className="ui-card-description mt-4 text-slate-600">
              Follow practicum activity across your classroom and keep reviews, progress, and feedback together.
            </p>
            <ul className="mt-4 space-y-3">
              {instructorHighlights.map((item) => <CheckItem key={item}>{item}</CheckItem>)}
            </ul>
            <div className="mt-5 border-t border-slate-200 pt-3">
              <Link className="text-sm font-semibold text-slate-950 hover:text-blue-800" href="/login?role=instructor">
                Faculty Login Portal <span aria-hidden="true">→</span>
              </Link>
            </div>
          </article>
        </div>
      </section>

      <section
        aria-labelledby="start-title"
        className="-mx-4 bg-slate-950 px-4 py-10 text-center text-white sm:-mx-6 sm:px-6 sm:py-12 lg:-mx-8 lg:px-8"
      >
        <div className="mx-auto max-w-7xl">
          <h2 className="ui-heading-2 text-white" id="start-title">
            Ready to simplify your OJT compliance?
          </h2>
          <p className="ui-description mx-auto mt-2 max-w-xl text-blue-100">
            Join interns and practicum coordinators moving to clearer, more connected internship tracking.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link
              className="inline-flex min-w-36 items-center justify-center gap-2 bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              href="/register"
            >
              Register as Intern
              <span aria-hidden="true">↗</span>
            </Link>
            <Link
              className="inline-flex min-w-36 items-center justify-center gap-2 bg-white px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              href="/login?role=instructor"
            >
              Instructor Portal
              <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

import Image from "next/image";
import Link from "next/link";
import { ServerClock } from "@/components/shared/server-clock";
import { Card, StatusBadge } from "@/components/shared/controls";

const cards = [
  {
    label: "TELEMETRY / #01",
    title: "Tamper-resistant attendance",
    text: "Record time in and out, review daily entries, and request corrections when a record needs attention.",
    tags: ["DAILY RECORDS", "REVIEWABLE"],
  },
  {
    label: "DELIVERABLES / #02",
    title: "Unified reports and submissions",
    text: "Keep accomplishment reports, requirement submissions, and their revision history together.",
    tags: ["SUBMISSIONS", "VERSIONED"],
  },
  {
    label: "ACCUMULATION / #03",
    title: "Progress toward completion",
    text: "Follow OJT hours, report status, and instructor evaluations throughout the placement.",
    tags: ["OJT PROGRESS", "INTERN + INSTRUCTOR"],
  },
];

const platform = [
  { title: "Application layer", lines: ["Next.js-style App Router", "Shared public route shell", "Worker-rendered pages"] },
  { title: "Data foundation", lines: ["Cloudflare D1", "Drizzle ORM schema", "Reviewed SQL migrations"] },
  { title: "File storage", lines: ["Cloudflare R2 binding", "Private file access planned", "Server-side credentials"] },
  { title: "Request boundary", lines: ["Versioned /api/v1 foundation", "Same-origin requests", "Shared response contract"] },
];

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="font-mono text-[10px] font-semibold uppercase tracking-[.16em] text-blue-700">{children}</p>;
}

function PreviewWindow({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="overflow-hidden rounded-md border border-slate-300 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-3 py-2 font-mono text-[9px] font-semibold uppercase tracking-wide text-slate-700">
        <span className="truncate">{title}</span>
        <StatusBadge variant="info">UI preview</StatusBadge>
      </div>
      {children}
    </section>
  );
}

export default function Home() {
  return (
    <div className="landing-page">
      <section aria-labelledby="hero-title" className="pb-10 pt-12 text-center sm:pb-12 sm:pt-16">
        <Eyebrow>TRACKTERN / OJT MONITORING SYSTEM</Eyebrow>
        <h1 id="hero-title" className="mx-auto mt-4 max-w-3xl text-4xl font-bold leading-[1.08] tracking-tight text-slate-950 sm:text-5xl">
          Modern OJT tracking built for interns and instructors.
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-slate-600 sm:text-base">
          Keep attendance, reports, requirements, and progress connected throughout an internship.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link className="rounded-sm bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800" href="/register">
            Create an account
          </Link>
          <Link className="rounded-sm border border-slate-400 bg-white px-5 py-3 text-sm font-semibold text-slate-900 hover:bg-slate-50" href="#capabilities">
            Explore capabilities
          </Link>
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 font-mono text-[9px] uppercase tracking-wide text-slate-500">
          <span>Attendance records</span>
          <span>Reports and submissions</span>
          <span>Instructor review</span>
          <Link className="underline underline-offset-2" href="/qdtr">Public QDTR</Link>
        </div>
      </section>

      <section aria-label="TrackTern interface previews" className="grid gap-4 bg-slate-100 p-3 sm:grid-cols-2 sm:p-5">
        <PreviewWindow title="FIELD_COLLABORATION.EXE">
          <div className="flex min-h-56 items-center justify-center bg-slate-50 p-4 sm:min-h-64">
            <Image
              src="/images/landing page.webp"
              alt="An intern and an instructor reviewing progress together."
              width={630}
              height={627}
              sizes="(min-width: 640px) 45vw, 90vw"
              priority
              className="h-auto max-h-64 w-full object-contain"
            />
          </div>
          <div className="flex justify-between gap-3 border-t border-slate-200 px-3 py-2 font-mono text-[9px] text-slate-600">
            <span>INTERN + INSTRUCTOR</span><span>SHARED WORKFLOW</span>
          </div>
        </PreviewWindow>

        <PreviewWindow title="TIME_LOG / ATTENDANCE REVIEW">
          <div className="space-y-3 p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-slate-200 bg-slate-50 p-3 sm:p-4">
              <ServerClock serverTimestamp={Date.now()} />
              <span className="rounded-sm border border-blue-200 bg-blue-50 px-2 py-1 font-mono text-[9px] font-semibold uppercase text-blue-800">
                Status: preview
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-sm border border-slate-200 p-3">
                <p className="font-mono text-[9px] uppercase text-slate-500">Attendance</p>
                <p className="mt-1 text-sm font-semibold">Time-in · time-out</p>
              </div>
              <div className="rounded-sm border border-slate-200 p-3">
                <p className="font-mono text-[9px] uppercase text-slate-500">Review</p>
                <p className="mt-1 text-sm font-semibold">Instructor review</p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
              <Link className="rounded-sm bg-blue-700 px-3 py-2 text-center font-mono text-[10px] font-semibold uppercase tracking-wide text-white hover:bg-blue-800" href="/login?role=intern">
                Sign in to manage time records
              </Link>
              <Link className="rounded-sm border border-slate-300 px-3 py-2 text-center font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-800 hover:bg-slate-50" href="/qdtr">
                Open QDTR
              </Link>
            </div>
          </div>
        </PreviewWindow>
      </section>

      <section id="capabilities" aria-labelledby="capabilities-title" className="scroll-mt-6 py-12 sm:py-16">
        <Eyebrow>System capabilities / overview</Eyebrow>
        <h2 id="capabilities-title" className="mt-2 text-2xl font-bold tracking-tight text-slate-950">
          One place for the work that makes up an internship.
        </h2>
        <ul className="mt-6 grid gap-3 md:grid-cols-3">
          {cards.map((card) => (
            <li key={card.title}>
              <Card className="flex h-full flex-col">
              <Eyebrow>{card.label}</Eyebrow>
              <h3 className="mt-3 text-base font-semibold text-slate-950">{card.title}</h3>
              <p className="mt-2 flex-1 text-sm leading-6 text-slate-600">{card.text}</p>
              <div className="mt-4 flex justify-between gap-2 border-t border-slate-100 pt-3 font-mono text-[8px] uppercase tracking-wide text-blue-800">
                {card.tags.map((tag) => <span key={tag}>{tag}</span>)}
              </div>
              </Card>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="workflow-title" className="border-y border-slate-200 bg-slate-50 px-4 py-10 sm:px-6 sm:py-14">
        <Eyebrow>Role-based experiences</Eyebrow>
        <h2 id="workflow-title" className="mt-2 text-2xl font-bold tracking-tight text-slate-950">
          Two roles. One connected workflow.
        </h2>
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <article className="rounded-md border border-slate-200 bg-white p-5">
            <Eyebrow>Intern experience</Eyebrow>
            <h3 className="mt-2 text-lg font-semibold">Keep your OJT record together.</h3>
            <ul className="mt-4 space-y-3 text-sm text-slate-700">
              <li>01 / Record daily attendance</li>
              <li>02 / Submit accomplishment reports</li>
              <li>03 / Send requirements for review</li>
              <li>04 / Track instructor feedback</li>
            </ul>
            <Link className="mt-5 inline-block text-sm font-semibold text-blue-800 underline underline-offset-4" href="/login?role=intern">Intern login</Link>
          </article>
          <article className="rounded-md border border-slate-200 bg-white p-5">
            <Eyebrow>Instructor experience</Eyebrow>
            <h3 className="mt-2 text-lg font-semibold">Review progress across your classroom.</h3>
            <ul className="mt-4 space-y-3 text-sm text-slate-700">
              <li>01 / Organize interns in classrooms</li>
              <li>02 / Review time records and reports</li>
              <li>03 / Manage requirements and submissions</li>
              <li>04 / Share feedback and evaluations</li>
            </ul>
            <Link className="mt-5 inline-block text-sm font-semibold text-blue-800 underline underline-offset-4" href="/login?role=instructor">Instructor login</Link>
          </article>
        </div>
      </section>

      <section id="platform" aria-labelledby="platform-title" className="scroll-mt-6 py-12 sm:py-16">
        <Eyebrow>Platform foundation</Eyebrow>
        <h2 id="platform-title" className="mt-2 text-2xl font-bold tracking-tight text-slate-950">
          Designed around a clear, auditable foundation.
        </h2>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {platform.map((item) => (
            <li key={item.title} className="rounded-md border border-slate-200 bg-slate-50 p-4">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-wide text-slate-900">{item.title}</h3>
              <ul className="mt-3 space-y-2 font-mono text-[10px] leading-5 text-slate-600">
                {item.lines.map((line) => <li key={line}>{line}</li>)}
              </ul>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="start-title" className="rounded-md bg-slate-950 p-6 text-white sm:p-10">
        <div className="grid items-center gap-6 md:grid-cols-[1fr_auto]">
          <div>
            <Eyebrow>TrackTern / get started</Eyebrow>
            <h2 id="start-title" className="mt-3 text-2xl font-bold sm:text-3xl">Start your TrackTern journey.</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
              Choose the sign-in page for your role, create an account, or open the public QDTR.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link className="rounded-sm bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-500" href="/register">Create account</Link>
            <Link className="rounded-sm border border-slate-500 px-4 py-3 text-sm font-semibold text-white hover:bg-slate-800" href="/qdtr">Open QDTR</Link>
          </div>
        </div>
      </section>
    </div>
  );
}

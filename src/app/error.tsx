"use client";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="p-6">
      <section role="alert" className="max-w-xl space-y-4">
        <h1 className="ui-heading-1 text-slate-950">Something went wrong</h1>
        <p className="ui-description text-slate-700">Please try again, or return to the public home page.</p>
        <div className="flex flex-wrap gap-4">
          <button type="button" className="font-semibold text-blue-800 underline" onClick={reset}>Try again</button>
          <a className="font-semibold text-blue-800 underline" href="/">Go home</a>
        </div>
      </section>
    </main>
  );
}

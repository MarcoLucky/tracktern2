export default function Loading() {
  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/10 px-4 py-6"
      role="status"
    >
      <section className="ui-card flex size-20 items-center justify-center border-slate-200 p-0 shadow-2xl" aria-label="Loading page">
        <svg
          aria-hidden="true"
          className="size-9 animate-spin text-blue-700 motion-reduce:animate-none"
          fill="none"
          viewBox="0 0 24 24"
        >
          <circle className="opacity-25" cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="3" />
          <path className="opacity-90" d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeLinecap="round" strokeWidth="3" />
        </svg>
      </section>
    </div>
  );
}

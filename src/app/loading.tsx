function SkeletonBlock({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-md bg-slate-200 motion-reduce:animate-none ${className}`} />;
}

export default function Loading() {
  return (
    <div aria-busy="true" aria-live="polite" className="min-h-screen bg-slate-50" role="status">
      <span className="sr-only">Loading page</span>

      <header aria-hidden="true" className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-[4.25rem] w-full max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <SkeletonBlock className="h-8 w-32" />
          <div className="flex items-center gap-3">
            <SkeletonBlock className="hidden h-3 w-20 sm:block" />
            <SkeletonBlock className="size-9 rounded-full" />
          </div>
        </div>
      </header>

      <main aria-hidden="true" className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        <div className="mb-7 space-y-3">
          <SkeletonBlock className="h-8 w-56 max-w-full sm:h-10 sm:w-72" />
          <SkeletonBlock className="h-4 w-80 max-w-full" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <section key={item} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <SkeletonBlock className="h-4 w-28" />
              <SkeletonBlock className="mt-4 h-8 w-20" />
              <SkeletonBlock className="mt-3 h-3 w-40 max-w-full" />
            </section>
          ))}
        </div>

        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-6 flex items-center justify-between gap-4">
            <SkeletonBlock className="h-5 w-40 max-w-[55%]" />
            <SkeletonBlock className="h-9 w-24" />
          </div>
          <div className="space-y-4">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="flex items-center gap-3 border-b border-slate-100 pb-4 last:border-0 last:pb-0">
                <SkeletonBlock className="size-10 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-2">
                  <SkeletonBlock className="h-3.5 w-1/3" />
                  <SkeletonBlock className="h-3 w-2/3" />
                </div>
                <SkeletonBlock className="hidden h-7 w-20 sm:block" />
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

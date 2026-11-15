export function PageTitle({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-6 space-y-2">
      <h1 className="text-3xl font-semibold text-slate-950">{title}</h1>
      {description && <p className="text-slate-700">{description}</p>}
    </header>
  );
}

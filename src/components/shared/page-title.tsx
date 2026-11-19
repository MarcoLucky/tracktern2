export function PageTitle({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-6 space-y-2">
      <h1 className="ui-heading-1 text-slate-950">{title}</h1>
      {description && <p className="ui-description text-slate-700">{description}</p>}
    </header>
  );
}

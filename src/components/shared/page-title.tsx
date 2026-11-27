export function PageTitle({ title, description }: { title: string; description?: string }) {
  return (
    <header className="mb-6 min-w-0 space-y-2">
      <h1 className="ui-heading-1 min-w-0 break-words text-slate-950">{title}</h1>
      {description && <p className="ui-description break-words text-slate-700">{description}</p>}
    </header>
  );
}

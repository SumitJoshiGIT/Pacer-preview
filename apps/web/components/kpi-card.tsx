interface KpiCardProps {
  title: string;
  value: string;
  hint: string;
}

export function KpiCard({ title, value, hint }: KpiCardProps) {
  return (
    <article className="rounded-lg border border-slate-700 bg-panel p-4">
      <p className="text-sm text-slate-300">{title}</p>
      <p className="mt-2 text-2xl font-semibold text-white">{value}</p>
      <p className="mt-1 text-xs text-slate-400">{hint}</p>
    </article>
  );
}

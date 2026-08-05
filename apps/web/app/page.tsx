import { KpiCard } from "../components/kpi-card";

const kpis = [
  { title: "Bus-Factor High Risk Modules", value: "4", hint: "Modules with bus factor = 1" },
  { title: "Webhook Throughput", value: "432/min", hint: "Current queue ingestion rate" },
  { title: "Average Bot First Token", value: "0.98s", hint: "Under NFR target (1.2s)" },
  { title: "Documentation Pending Review", value: "17", hint: "AI-generated wiki drafts" }
];

const heatmap = [
  ["Payments", "red"],
  ["Auth", "yellow"],
  ["Billing", "red"],
  ["Search", "green"]
] as const;

export default function DashboardPage() {
  return (
    <main className="min-h-screen bg-bg p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header>
          <h1 className="text-3xl font-bold text-white">AetherIntel Dashboard</h1>
          <p className="mt-2 text-slate-300">
            Knowledge distribution, technical debt and ingestion observability.
          </p>
        </header>

        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {kpis.map((kpi) => (
            <KpiCard key={kpi.title} title={kpi.title} value={kpi.value} hint={kpi.hint} />
          ))}
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <article className="rounded-lg border border-slate-700 bg-panel p-4 lg:col-span-2">
            <h2 className="text-lg font-semibold text-white">Technical Debt Heatmap</h2>
            <p className="text-sm text-slate-300">Code churn vs Slack support volume</p>
            <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              {heatmap.map(([name, zone]) => (
                <div
                  key={name}
                  className={`rounded-md p-3 text-center text-sm font-medium text-white ${
                    zone === "red"
                      ? "bg-red-500/80"
                      : zone === "yellow"
                        ? "bg-yellow-500/80"
                        : "bg-emerald-500/80"
                  }`}
                >
                  {name}
                </div>
              ))}
            </div>
          </article>

          <article className="rounded-lg border border-slate-700 bg-panel p-4">
            <h2 className="text-lg font-semibold text-white">Documentation Review Queue</h2>
            <ul className="mt-4 space-y-2 text-sm text-slate-200">
              <li>• payments-retry-policy.md — awaiting lead approval</li>
              <li>• service-discovery-playbook.md — needs edits</li>
              <li>• onboarding-event-topics.md — pending verification</li>
            </ul>
          </article>
        </section>
      </div>
    </main>
  );
}

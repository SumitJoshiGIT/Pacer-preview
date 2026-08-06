import { KpiCard } from "../components/kpi-card";

const kpis = [
  { title: "Connected Repositories", value: "2", hint: "Startup plan limit: 5 repositories" },
  { title: "Webhook Queue Lag", value: "12s", hint: "p95 webhook-to-processed target: under 60s" },
  { title: "Worker Throughput", value: "186/min", hint: "Push + PR + issues events" },
  { title: "Billing Status", value: "Trialing", hint: "14 days remaining in trial period" }
];

const onboardingSteps = [
  "Install or reconfigure the GitHub App",
  "Select repositories allowed for indexing",
  "Run initial Index Codebase job per repository",
  "Enable live webhook processing after index checkpoint"
];

const eventPolicies = [
  { event: "push", behavior: "Compute changed-file tree hashes and update graph + embeddings" },
  { event: "pull_request", behavior: "Recompute code only when head.sha changes; otherwise metadata only" },
  { event: "issues/comments", behavior: "Embed content and link to graph references when resolvable" }
];

export default function DashboardPage() {
  return (
    <main className="min-h-screen bg-bg p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header>
          <h1 className="text-3xl font-bold text-white">AetherIntel Control Plane</h1>
          <p className="mt-2 text-slate-300">
            Startup deployment profile with GitHub ingestion, deterministic worker updates, and Stripe entitlement
            gating.
          </p>
        </header>

        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {kpis.map((kpi) => (
            <KpiCard key={kpi.title} title={kpi.title} value={kpi.value} hint={kpi.hint} />
          ))}
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <article className="rounded-lg border border-slate-700 bg-panel p-4 lg:col-span-2">
            <h2 className="text-lg font-semibold text-white">Repository Onboarding Flow</h2>
            <ol className="mt-3 space-y-2 text-sm text-slate-200">
              {onboardingSteps.map((step) => (
                <li key={step}>• {step}</li>
              ))}
            </ol>
            <div className="mt-4 rounded-md border border-slate-600 bg-slate-900/60 p-3 text-xs text-slate-300">
              State model: connected → indexing → indexed → live_webhook
            </div>
          </article>

          <article className="rounded-lg border border-slate-700 bg-panel p-4">
            <h2 className="text-lg font-semibold text-white">Billing Entitlements</h2>
            <ul className="mt-3 space-y-2 text-sm text-slate-200">
              <li>• Plan: startup</li>
              <li>• Repositories: 2 / 5</li>
              <li>• Index jobs this month: 28 / 500</li>
              <li>• Embeddings: 128k / 500k</li>
            </ul>
            <button className="mt-4 rounded-md bg-indigo-500 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-400">
              Manage Billing
            </button>
          </article>
        </section>

        <section className="rounded-lg border border-slate-700 bg-panel p-4">
          <h2 className="text-lg font-semibold text-white">Webhook Processing Policies</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-sm text-slate-200">
              <thead>
                <tr className="text-left text-slate-300">
                  <th className="py-2 pr-4">Event</th>
                  <th className="py-2">Worker Policy</th>
                </tr>
              </thead>
              <tbody>
                {eventPolicies.map((item) => (
                  <tr key={item.event} className="border-t border-slate-700">
                    <td className="py-2 pr-4 font-medium text-white">{item.event}</td>
                    <td className="py-2">{item.behavior}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}

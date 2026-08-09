import Link from "next/link";
import { KpiCard } from "../components/kpi-card";
import { PlanComparisonTable } from "../components/plan-comparison-table";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Button } from "../components/ui/button";

const features = [
  {
    title: "GitHub ingestion",
    body: "Install the GitHub App, pick repositories, and every push/PR/issue event flows into a live codebase graph."
  },
  {
    title: "Deterministic worker updates",
    body: "Changed-file tree hashes drive incremental re-indexing — no full re-scan on every commit."
  },
  {
    title: "Entitlement-gated billing",
    body: "Plan limits (repositories, index jobs, embeddings) are enforced per organization, not per seat."
  }
];

// Same values as apps/web/app/dashboard/page.tsx's KPI row — this preview
// should look like the real dashboard, not a simplified stand-in for it.
const previewKpis = [
  {
    title: "Connected Repositories",
    value: "2",
    hint: "Startup plan limit: 5 repositories",
    comparison: "+1 this month",
    trend: [1, 1, 2, 2, 2]
  },
  {
    title: "Webhook Queue Lag",
    value: "12s",
    hint: "p95 webhook-to-processed target: under 60s",
    comparison: "-3s vs last hour",
    trend: [18, 15, 14, 16, 12],
    status: { status: "success" as const, label: "Healthy" }
  },
  {
    title: "Worker Throughput",
    value: "186/min",
    hint: "Push + PR + issues events",
    comparison: "+12% vs yesterday",
    trend: [150, 162, 170, 180, 186]
  },
  {
    title: "Billing Status",
    value: "Trialing",
    hint: "14 days remaining in trial period",
    status: { status: "warning" as const, label: "Trial" }
  }
];

// Placeholder tiers — no real pricing exists yet, replace before launch.
const plans = [
  { name: "Free", price: "$0", blurb: "1 repository, community support." },
  { name: "Startup", price: "$—/mo", blurb: "5 repositories, priority indexing." },
  { name: "Enterprise", price: "Contact us", blurb: "Unlimited repositories, SSO, dedicated support." }
];

export default function HomePage() {
  return (
    <main>
      {/* The one deliberate flourish on the page — everything else stays flat,
          per design-strategy.md's Linear-derived restraint principle. A soft,
          low-opacity radial glow behind the hero only; nothing else in the
          app uses a gradient. */}
      <section className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px] opacity-[0.15] blur-3xl"
          style={{
            background: "radial-gradient(ellipse 600px 300px at 50% 0%, var(--primary), transparent 70%)"
          }}
        />
        <div className="mx-auto max-w-5xl px-8 py-24 text-center">
          <h1 className="text-4xl font-semibold tracking-tight text-balance">
            Autonomous codebase intelligence, wired to GitHub
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-muted-foreground">
            Aether turns your repository activity into a live, queryable graph — indexed automatically, updated
            deterministically, and gated by the plan your org is on.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Button asChild size="lg">
              <Link href="/signup">Get started</Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/login">Log in</Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-8 py-8">
        <div className="grid gap-4 md:grid-cols-3">
          {features.map((feature) => (
            <Card key={feature.title} className="transition-colors hover:ring-foreground/20">
              <CardHeader>
                <CardTitle>{feature.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{feature.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-8 py-8">
        <h2 className="text-xl font-semibold tracking-tight">Preview</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          What your control plane looks like once repositories are connected.
        </p>
        <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {previewKpis.map((kpi) => (
            <KpiCard
              key={kpi.title}
              title={kpi.title}
              value={kpi.value}
              hint={kpi.hint}
              comparison={kpi.comparison}
              trend={kpi.trend}
              status={kpi.status}
            />
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-8 py-8 pb-24">
        <h2 className="text-xl font-semibold tracking-tight">Plans</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {plans.map((plan) => (
            <Card key={plan.name} className="transition-colors hover:ring-foreground/20">
              <CardHeader>
                <CardTitle>{plan.name}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-2xl font-semibold tracking-tight">{plan.price}</p>
                <p className="mt-2 text-sm text-muted-foreground">{plan.blurb}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="mt-6">
          <PlanComparisonTable />
        </div>
      </section>
    </main>
  );
}

import { KpiCard } from "../../components/kpi-card";
import { StatusChip } from "../../components/status-chip";
import { UsageMeter } from "../../components/usage-meter";
import { Card, CardContent, CardHeader, CardTitle } from "../../components/ui/card";
import { Button } from "../../components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../../components/ui/table";

const kpis = [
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

const onboardingSteps = [
  "Install or reconfigure the GitHub App",
  "Select repositories allowed for indexing",
  "Run initial Index Codebase job per repository",
  "Enable live webhook processing after index checkpoint"
];

// Illustrative position in the pipeline — one repo already live, the other
// still indexing. Reached stages render as StatusChip (success/processing,
// the "processing" dot animates); stages not yet reached stay muted plain
// text rather than a 5th color, per design-strategy.md's "no more than 4-5
// semantic colors" rule.
const pipelineStages: { label: string; state: "done" | "current" | "pending" }[] = [
  { label: "connected", state: "done" },
  { label: "indexing", state: "current" },
  { label: "indexed", state: "pending" },
  { label: "live_webhook", state: "pending" }
];

const eventPolicies = [
  { event: "push", behavior: "Compute changed-file tree hashes and update graph + embeddings" },
  { event: "pull_request", behavior: "Recompute code only when head.sha changes; otherwise metadata only" },
  { event: "issues/comments", behavior: "Embed content and link to graph references when resolvable" }
];

export default function DashboardPage() {
  return (
    <main className="p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Aether Control Plane</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Startup deployment profile with GitHub ingestion, deterministic worker updates, and Razorpay entitlement
            gating.
          </p>
        </header>

        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {kpis.map((kpi) => (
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
        </section>

        <section className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Repository Onboarding Flow</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-2 text-sm text-muted-foreground">
                {onboardingSteps.map((step) => (
                  <li key={step}>• {step}</li>
                ))}
              </ol>
              <div className="mt-4 flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/40 p-3">
                {pipelineStages.map((stage, i) => (
                  <div key={stage.label} className="flex items-center gap-2">
                    {stage.state === "pending" ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground/60">
                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground/40" />
                        {stage.label}
                      </span>
                    ) : (
                      <StatusChip
                        status={stage.state === "current" ? "processing" : "success"}
                        label={stage.label}
                      />
                    )}
                    {i < pipelineStages.length - 1 && <span className="text-muted-foreground/40">→</span>}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Billing Entitlements</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">Plan: startup</p>
              <div className="mt-3 space-y-3">
                <UsageMeter label="Repositories" current={2} limit={5} />
                <UsageMeter label="Index jobs this month" current={28} limit={500} />
                <UsageMeter
                  label="Embeddings"
                  current={128000}
                  limit={500000}
                  formatValue={(n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))}
                />
              </div>
              <Button className="mt-4 w-full" size="sm">
                Manage Billing
              </Button>
            </CardContent>
          </Card>
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Webhook Processing Policies</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Event</TableHead>
                  <TableHead>Worker Policy</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {eventPolicies.map((item) => (
                  <TableRow key={item.event}>
                    <TableCell className="font-medium">{item.event}</TableCell>
                    <TableCell className="text-muted-foreground">{item.behavior}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

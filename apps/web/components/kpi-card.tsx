"use client";

import { Line, LineChart, ResponsiveContainer } from "recharts";
import { StatusChip, type Status } from "./status-chip";
import { Card, CardContent, CardHeader } from "./ui/card";

interface KpiCardProps {
  title: string;
  value: string;
  hint: string;
  /** Secondary comparison metric, e.g. "+2 this week" (design-strategy.md KPI-card anatomy). */
  comparison?: string;
  /** Recent values for a sparkline trend — omit to render the plain (v1-shape) card. */
  trend?: number[];
  status?: { status: Status; label: string };
}

// Anatomy per design-strategy.md: one primary number, one secondary
// comparison, one small visual (sparkline) — capped at three elements, no
// more, so cards stay glanceable rather than turning into mini-dashboards.
export function KpiCard({ title, value, hint, comparison, trend, status }: KpiCardProps) {
  return (
    <Card className="gap-3 transition-colors hover:ring-foreground/20">
      <CardHeader className="flex-row items-start justify-between gap-2 space-y-0">
        <p className="text-sm text-muted-foreground">{title}</p>
        {status && <StatusChip status={status.status} label={status.label} />}
      </CardHeader>

      <CardContent>
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-2xl font-semibold tracking-tight">{value}</p>
            {comparison && <p className="mt-0.5 text-xs text-muted-foreground">{comparison}</p>}
          </div>

          {trend && trend.length > 1 && (
            <div className="h-8 w-20 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend.map((v) => ({ v }))}>
                  <Line type="monotone" dataKey="v" stroke="var(--primary)" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

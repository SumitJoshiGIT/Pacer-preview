import { Check, Minus } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";

type CellValue = string | boolean;

interface FeatureRow {
  feature: string;
  free: CellValue;
  startup: CellValue;
  enterprise: CellValue;
}

// Quantitative limits here match the dashboard's own mock entitlements
// (2/5 repos, 28/500 index jobs, 128k/500k embeddings sit under the
// "startup" column) so the two pages don't quote inconsistent numbers.
const rows: FeatureRow[] = [
  { feature: "Repositories", free: "1", startup: "5", enterprise: "Unlimited" },
  { feature: "Index jobs / month", free: "50", startup: "500", enterprise: "Unlimited" },
  { feature: "Embeddings", free: "50k", startup: "500k", enterprise: "Unlimited" },
  { feature: "Priority indexing", free: false, startup: true, enterprise: true },
  { feature: "SSO", free: false, startup: false, enterprise: true },
  { feature: "Dedicated support", free: false, startup: false, enterprise: true },
  { feature: "Community support", free: true, startup: true, enterprise: true }
];

function Cell({ value }: { value: CellValue }) {
  if (typeof value === "boolean") {
    return value ? (
      <Check className="size-4 text-success" aria-label="Included" />
    ) : (
      <Minus className="size-4 text-muted-foreground/40" aria-label="Not included" />
    );
  }
  return <span className="text-foreground">{value}</span>;
}

export function PlanComparisonTable() {
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/40">
            <TableHead>Feature</TableHead>
            <TableHead>Free</TableHead>
            <TableHead>Startup</TableHead>
            <TableHead>Enterprise</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.feature}>
              <TableCell className="font-medium">{row.feature}</TableCell>
              <TableCell>
                <Cell value={row.free} />
              </TableCell>
              <TableCell>
                <Cell value={row.startup} />
              </TableCell>
              <TableCell>
                <Cell value={row.enterprise} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

import { Badge } from "./ui/badge";

export type Status = "success" | "warning" | "processing" | "error" | "neutral";

interface StatusChipProps {
  status: Status;
  label: string;
}

// "processing" and "error" reuse the primary/destructive tokens rather than
// getting dedicated CSS variables — only success/warning are genuinely new
// semantics beyond what shadcn's base palette already provides.
const DOT_CLASS: Record<Status, string> = {
  success: "bg-success",
  warning: "bg-warning",
  processing: "bg-primary animate-pulse",
  error: "bg-destructive",
  neutral: "bg-muted-foreground"
};

const TEXT_CLASS: Record<Status, string> = {
  success: "text-success",
  warning: "text-warning",
  processing: "text-primary",
  error: "text-destructive",
  neutral: "text-muted-foreground"
};

// The dot animates only while "processing" (design-strategy.md: the
// animation itself is the "this is actively happening" signal, not just the
// color) — every other status is a terminal state, rendered static.
export function StatusChip({ status, label }: StatusChipProps) {
  return (
    <Badge variant="outline" className="gap-1.5 font-medium">
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASS[status]}`} />
      <span className={TEXT_CLASS[status]}>{label}</span>
    </Badge>
  );
}

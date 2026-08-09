import { Progress } from "./ui/progress";

interface UsageMeterProps {
  label: string;
  current: number;
  limit: number;
  formatValue?: (n: number) => string;
}

const defaultFormat = (n: number) => n.toLocaleString();

// Fill color shifts as usage approaches the limit, reusing the same
// semantic tokens as StatusChip so "near limit" reads consistently with
// every other warning/error state in the product (design-strategy.md).
export function UsageMeter({ label, current, limit, formatValue = defaultFormat }: UsageMeterProps) {
  const percent = Math.min(100, (current / limit) * 100);
  const nearLimit = current >= limit || percent >= 80;
  const indicatorClassName = current >= limit ? "bg-destructive" : percent >= 80 ? "bg-warning" : undefined;
  const valueClassName = current >= limit ? "text-destructive" : percent >= 80 ? "text-warning" : "text-foreground";

  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className={valueClassName}>
          {formatValue(current)} / {formatValue(limit)}
        </span>
      </div>
      <Progress value={percent} className="mt-1.5" indicatorClassName={indicatorClassName} />
      {nearLimit && current < limit && <p className="mt-1 text-xs text-warning">Approaching plan limit</p>}
    </div>
  );
}

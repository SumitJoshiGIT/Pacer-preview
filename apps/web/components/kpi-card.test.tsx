import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { KpiCard } from "./kpi-card";

describe("KpiCard", () => {
  it("renders title, value and hint", () => {
    render(<KpiCard title="Repositories" value="2" hint="Startup plan limit: 5" />);
    expect(screen.getByText("Repositories")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("Startup plan limit: 5")).toBeInTheDocument();
  });

  it("renders the comparison line only when provided", () => {
    const { rerender } = render(<KpiCard title="X" value="1" hint="h" comparison="+1 this week" />);
    expect(screen.getByText("+1 this week")).toBeInTheDocument();

    rerender(<KpiCard title="X" value="1" hint="h" />);
    expect(screen.queryByText("+1 this week")).not.toBeInTheDocument();
  });

  it("renders a status chip only when status is provided", () => {
    render(<KpiCard title="X" value="1" hint="h" status={{ status: "success", label: "Healthy" }} />);
    expect(screen.getByText("Healthy")).toBeInTheDocument();
  });

  it("omits the sparkline when trend has fewer than two points", () => {
    const { container } = render(<KpiCard title="X" value="1" hint="h" trend={[5]} />);
    expect(container.querySelector(".recharts-responsive-container")).toBeNull();
  });

  it("renders the sparkline when trend has at least two points", () => {
    const { container } = render(<KpiCard title="X" value="1" hint="h" trend={[1, 2, 3]} />);
    expect(container.querySelector(".recharts-responsive-container")).not.toBeNull();
  });
});

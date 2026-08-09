import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PlanComparisonTable } from "./plan-comparison-table";

describe("PlanComparisonTable", () => {
  it("renders the three plan column headers", () => {
    render(<PlanComparisonTable />);
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getByText("Startup")).toBeInTheDocument();
    expect(screen.getByText("Enterprise")).toBeInTheDocument();
  });

  it("renders every feature row", () => {
    render(<PlanComparisonTable />);
    expect(screen.getByText("Repositories")).toBeInTheDocument();
    expect(screen.getByText("SSO")).toBeInTheDocument();
    expect(screen.getByText("Dedicated support")).toBeInTheDocument();
  });

  it("renders check/minus icons for boolean feature cells", () => {
    render(<PlanComparisonTable />);
    expect(screen.getAllByLabelText("Included").length).toBeGreaterThan(0);
    expect(screen.getAllByLabelText("Not included").length).toBeGreaterThan(0);
  });

  it("renders quantitative values as plain text", () => {
    render(<PlanComparisonTable />);
    expect(screen.getAllByText("Unlimited").length).toBeGreaterThan(0);
    expect(screen.getByText("500k")).toBeInTheDocument();
  });
});

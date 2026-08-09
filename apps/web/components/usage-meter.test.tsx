import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { UsageMeter } from "./usage-meter";

describe("UsageMeter", () => {
  it("renders label and formatted current/limit values", () => {
    render(<UsageMeter label="Repositories" current={2} limit={5} />);
    expect(screen.getByText("Repositories")).toBeInTheDocument();
    expect(screen.getByText("2 / 5")).toBeInTheDocument();
  });

  it("uses a custom formatValue function when provided", () => {
    render(
      <UsageMeter
        label="Embeddings"
        current={128000}
        limit={500000}
        formatValue={(n) => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))}
      />,
    );
    expect(screen.getByText("128k / 500k")).toBeInTheDocument();
  });

  it("does not show the approaching-limit warning comfortably under the threshold", () => {
    render(<UsageMeter label="Repositories" current={1} limit={5} />);
    expect(screen.queryByText("Approaching plan limit")).not.toBeInTheDocument();
  });

  it("shows the approaching-limit warning at or above 80%", () => {
    render(<UsageMeter label="Repositories" current={4} limit={5} />);
    expect(screen.getByText("Approaching plan limit")).toBeInTheDocument();
  });

  it("hides the approaching-limit warning once the limit is fully reached", () => {
    // nearLimit is true but the text is suppressed once current >= limit (it's "at" the limit, not "approaching" it)
    render(<UsageMeter label="Repositories" current={5} limit={5} />);
    expect(screen.queryByText("Approaching plan limit")).not.toBeInTheDocument();
  });
});

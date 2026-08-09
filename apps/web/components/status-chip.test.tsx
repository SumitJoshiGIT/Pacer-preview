import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusChip, type Status } from "./status-chip";

describe("StatusChip", () => {
  it("renders the given label", () => {
    render(<StatusChip status="success" label="Healthy" />);
    expect(screen.getByText("Healthy")).toBeInTheDocument();
  });

  it.each<Status>(["success", "warning", "processing", "error", "neutral"])(
    "renders without crashing for status=%s",
    (status) => {
      render(<StatusChip status={status} label={status} />);
      expect(screen.getByText(status)).toBeInTheDocument();
    },
  );

  it("only animates the dot for the processing status", () => {
    const { container: processing } = render(<StatusChip status="processing" label="Working" />);
    expect(processing.querySelector(".animate-pulse")).not.toBeNull();

    const { container: success } = render(<StatusChip status="success" label="Done" />);
    expect(success.querySelector(".animate-pulse")).toBeNull();
  });
});

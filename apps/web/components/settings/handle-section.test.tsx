import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";

const { getMe, updateMe } = vi.hoisted(() => ({ getMe: vi.fn(), updateMe: vi.fn() }));
vi.mock("@/lib/users-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/users-api")>("@/lib/users-api");
  return { ...actual, getMe, updateMe };
});

import { HandleSection } from "./handle-section";

const me = { id: "u-1", name: "Ada", email: "ada@example.com", handle: "ada" };

function renderSection() {
  return render(<HandleSection />, { wrapper: createQueryWrapper() });
}

describe("HandleSection", () => {
  beforeEach(() => {
    getMe.mockReset();
    updateMe.mockReset();
  });

  it("renders nothing while loading", () => {
    getMe.mockReturnValue(new Promise(() => {})); // never resolves
    const { container } = renderSection();
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the current handle once loaded", async () => {
    getMe.mockResolvedValue(me);
    renderSection();
    expect(await screen.findByLabelText("Handle")).toHaveValue("ada");
  });

  it("disables Save until the handle actually changes", async () => {
    getMe.mockResolvedValue(me);
    const user = userEvent.setup();
    renderSection();

    await screen.findByLabelText("Handle");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await user.type(screen.getByLabelText("Handle"), "-lovelace");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  it("saves the new handle via updateMe and shows 'Saved'", async () => {
    getMe.mockResolvedValue(me);
    updateMe.mockResolvedValue({ ...me, handle: "ada-lovelace" });
    const user = userEvent.setup();
    renderSection();

    await screen.findByLabelText("Handle");
    await user.type(screen.getByLabelText("Handle"), "-lovelace");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(updateMe).toHaveBeenCalledWith({ handle: "ada-lovelace" }));
    expect(await screen.findByRole("button", { name: "Saved" })).toBeInTheDocument();
  });

  it("shows the server error on a conflict", async () => {
    getMe.mockResolvedValue(me);
    updateMe.mockRejectedValue(new Error("Handle \"taken\" is already in use"));
    const user = userEvent.setup();
    renderSection();

    await screen.findByLabelText("Handle");
    await user.type(screen.getByLabelText("Handle"), "-x");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Something went wrong.")).toBeInTheDocument();
  });

  it("shows 'Copied' feedback after clicking Copy", async () => {
    // jsdom's own navigator.clipboard.writeText (not a project stub) backs
    // this — asserting the observable UI feedback rather than the call
    // itself, since jsdom's Clipboard object isn't reliably substitutable
    // from a test in this environment.
    getMe.mockResolvedValue(me);
    const user = userEvent.setup();
    renderSection();

    await screen.findByLabelText("Handle");
    await user.click(screen.getByRole("button", { name: "Copy" }));

    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });
});

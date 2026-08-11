import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createQueryWrapper } from "@/test-utils/react-query";
import type { User } from "@/lib/users-api";

const { listUsers } = vi.hoisted(() => ({ listUsers: vi.fn() }));
vi.mock("@/lib/users-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/users-api")>("@/lib/users-api");
  return { ...actual, listUsers };
});

import { UserSearchCombobox } from "./user-search-combobox";

const ada: User = { id: "u-1", name: "Ada Lovelace", email: "ada@example.com", handle: "ada" };
const grace: User = { id: "u-2", name: "Grace Hopper", email: "grace@example.com", handle: "grace" };

function renderCombobox(props: Partial<React.ComponentProps<typeof UserSearchCombobox>> = {}) {
  const onSelect = props.onSelect ?? vi.fn();
  return render(<UserSearchCombobox value={props.value ?? null} onSelect={onSelect} {...props} />, {
    wrapper: createQueryWrapper(),
  });
}

describe("UserSearchCombobox", () => {
  beforeEach(() => {
    listUsers.mockReset();
    listUsers.mockResolvedValue({ items: [ada, grace], page: 1, limit: 20, total: 2 });
  });

  it("shows a placeholder and prompts to search before typing", async () => {
    const user = userEvent.setup();
    renderCombobox();

    expect(screen.getByText("Search by name, email, or handle...")).toBeInTheDocument();
    await user.click(screen.getByRole("combobox"));
    expect(await screen.findByText("Start typing to search.")).toBeInTheDocument();
    expect(listUsers).not.toHaveBeenCalled();
  });

  it("debounces the search query, not firing on every keystroke", async () => {
    const user = userEvent.setup();
    renderCombobox();

    await user.click(screen.getByRole("combobox"));
    await user.type(screen.getByPlaceholderText(/search by name, email, or handle/i), "ada");

    await waitFor(() => expect(listUsers).toHaveBeenCalledWith({ search: "ada", limit: 20 }));
    // Every intermediate keystroke ("a", "ad") would have fired its own call
    // without debouncing — only the settled value should ever be queried.
    expect(listUsers).not.toHaveBeenCalledWith({ search: "a", limit: 20 });
    expect(listUsers).not.toHaveBeenCalledWith({ search: "ad", limit: 20 });
  });

  it("renders search results with name, handle and email", async () => {
    const user = userEvent.setup();
    renderCombobox();

    await user.click(screen.getByRole("combobox"));
    await user.type(screen.getByPlaceholderText(/search by name, email, or handle/i), "a");

    expect(await screen.findByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("@ada")).toBeInTheDocument();
    expect(screen.getByText("ada@example.com")).toBeInTheDocument();
  });

  it("excludes ids passed via excludeUserIds", async () => {
    const user = userEvent.setup();
    renderCombobox({ excludeUserIds: ["u-1"] });

    await user.click(screen.getByRole("combobox"));
    await user.type(screen.getByPlaceholderText(/search by name, email, or handle/i), "a");

    await screen.findByText("Grace Hopper");
    expect(screen.queryByText("Ada Lovelace")).not.toBeInTheDocument();
  });

  it("selects a user, closes the popover and clears the query", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    renderCombobox({ onSelect });

    await user.click(screen.getByRole("combobox"));
    await user.type(screen.getByPlaceholderText(/search by name, email, or handle/i), "a");
    await user.click(await screen.findByText("Ada Lovelace"));

    expect(onSelect).toHaveBeenCalledWith(ada);
    await waitFor(() => expect(screen.queryByText("Start typing to search.")).not.toBeInTheDocument());
  });

  it("shows the selected user's name and handle on the trigger", () => {
    renderCombobox({ value: ada });
    expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
    expect(screen.getByText("@ada")).toBeInTheDocument();
  });

  it("shows a no-results message when nothing matches", async () => {
    listUsers.mockResolvedValue({ items: [], page: 1, limit: 20, total: 0 });
    const user = userEvent.setup();
    renderCombobox();

    await user.click(screen.getByRole("combobox"));
    await user.type(screen.getByPlaceholderText(/search by name, email, or handle/i), "zzz");

    expect(await screen.findByText("No users found.")).toBeInTheDocument();
  });
});

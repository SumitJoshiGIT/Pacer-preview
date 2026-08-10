"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { listUsers, type User } from "@/lib/users-api";

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timeout = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timeout);
  }, [value, delayMs]);
  return debounced;
}

interface UserSearchComboboxProps {
  value: User | null;
  onSelect: (user: User) => void;
  /** Already-a-member / already-invited ids to hide from results (e.g. current org/project members). */
  excludeUserIds?: string[];
  placeholder?: string;
  disabled?: boolean;
}

/**
 * Debounced search against GET /users?search= (ILIKE across name/email/
 * handle server-side) — replaces the old pattern of fetching up to 100
 * users into a plain <Select> (use-users-picker.ts), which silently
 * truncated once the org/user count passed that ceiling. Used anywhere a
 * specific person needs to be found by their unique handle, not just
 * picked from an already-known small list (that's still what
 * use-users-picker.ts's <Select> is for, e.g. team-member-add scoped to a
 * known org roster).
 */
export function UserSearchCombobox({ value, onSelect, excludeUserIds, placeholder, disabled }: UserSearchComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 250);

  const searchQuery = useQuery({
    queryKey: ["users", "search", debouncedQuery],
    queryFn: () => listUsers({ search: debouncedQuery, limit: 20 }),
    enabled: open && debouncedQuery.trim().length > 0,
  });

  const excluded = new Set(excludeUserIds ?? []);
  const results = (searchQuery.data?.items ?? []).filter((u) => !excluded.has(u.id));

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          {value ? (
            <span className="truncate">
              {value.name} <span className="text-muted-foreground">@{value.handle}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">{placeholder ?? "Search by name, email, or handle..."}</span>
          )}
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search by name, email, or handle..." value={query} onValueChange={setQuery} />
          <CommandList>
            {query.trim().length === 0 ? (
              <CommandEmpty>Start typing to search.</CommandEmpty>
            ) : searchQuery.isFetching ? (
              <CommandEmpty>Searching...</CommandEmpty>
            ) : results.length === 0 ? (
              <CommandEmpty>No users found.</CommandEmpty>
            ) : (
              <CommandGroup>
                {results.map((user) => (
                  <CommandItem
                    key={user.id}
                    value={user.id}
                    onSelect={() => {
                      onSelect(user);
                      setOpen(false);
                      setQuery("");
                    }}
                  >
                    <Check className={cn("size-4", value?.id === user.id ? "opacity-100" : "opacity-0")} />
                    <div className="min-w-0">
                      <p className="truncate text-sm">
                        {user.name} <span className="text-muted-foreground">@{user.handle}</span>
                      </p>
                      <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

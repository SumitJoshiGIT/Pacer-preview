"use client";

import { useQuery } from "@tanstack/react-query";
import { listUsers, userKeys } from "./users-api";

// Same rationale as use-orgs-picker.ts: limit=100 is the API's own ceiling,
// fetched once and reused everywhere a user needs to be resolved to a
// name/email (member pickers, member list rows).
const PICKER_PARAMS = { page: 1, limit: 100 };

export function useUsersPicker() {
  return useQuery({
    queryKey: userKeys.list(PICKER_PARAMS),
    queryFn: () => listUsers(PICKER_PARAMS),
  });
}

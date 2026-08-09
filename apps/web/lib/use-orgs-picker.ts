"use client";

import { useQuery } from "@tanstack/react-query";
import { listOrgs, orgKeys } from "./orgs-api";

// limit=100 is the API's own PaginationQueryDto ceiling (@Max(100)), not an
// arbitrary choice — beyond that this silently truncates. Acceptable at this
// project's scale; revisit with a searchable combobox if orgs ever grow past it.
const PICKER_PARAMS = { page: 1, limit: 100 };

/** Shared org list for pickers/filters — cached once per page load via react-query. */
export function useOrgsPicker() {
  return useQuery({
    queryKey: orgKeys.list(PICKER_PARAMS),
    queryFn: () => listOrgs(PICKER_PARAMS),
  });
}

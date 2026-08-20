"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMyOrgPermissions, orgKeys } from "./orgs-api";

const EMPTY_PERMISSIONS: string[] = [];

/** Org-scope analogue of use-project-permissions.ts's useProjectPermissions — see that hook's own comment for the gating-vs-enforcing distinction. */
export function useOrgPermissions(orgId: string) {
  const query = useQuery({
    queryKey: orgKeys.permissions(orgId),
    queryFn: () => getMyOrgPermissions(orgId),
  });
  const permissions = query.data ?? EMPTY_PERMISSIONS;
  const permissionSet = useMemo(() => new Set(permissions), [permissions]);

  return {
    has: (key: string) => permissionSet.has(key),
    isLoading: query.isLoading,
  };
}

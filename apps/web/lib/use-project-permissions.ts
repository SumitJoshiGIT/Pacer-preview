"use client";

import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMyProjectPermissions, projectKeys } from "./projects-api";

const EMPTY_PERMISSIONS: string[] = [];

/**
 * The current user's effective permission set for a project, as a `has()`
 * check — for gating which action buttons render, not for enforcing
 * anything (the API enforces; this only avoids showing a control that
 * would 403). `isLoading` is exposed so callers can hold off rendering
 * write actions until the real answer is in, rather than flashing them and
 * then hiding them once the permission set resolves.
 */
export function useProjectPermissions(projectId: string) {
  const query = useQuery({
    queryKey: projectKeys.permissions(projectId),
    queryFn: () => getMyProjectPermissions(projectId),
  });
  const permissions = query.data ?? EMPTY_PERMISSIONS;
  const permissionSet = useMemo(() => new Set(permissions), [permissions]);

  return {
    has: (key: string) => permissionSet.has(key),
    isLoading: query.isLoading,
  };
}

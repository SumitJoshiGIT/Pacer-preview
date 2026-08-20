"use client";

import { useQuery } from "@tanstack/react-query";
import { getProject, projectKeys } from "./projects-api";

/**
 * The project shell and every per-tab route fetch this with the same query
 * key, so React Query dedupes/shares the cache across them — the shell's
 * own fetch (for the header) and a leaf route's fetch each resolve from one
 * underlying request, not one per mount.
 */
export function useProject(projectId: string) {
  return useQuery({
    queryKey: projectKeys.detail(projectId),
    queryFn: () => getProject(projectId),
  });
}

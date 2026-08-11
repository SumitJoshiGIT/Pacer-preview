"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useOrgsPicker } from "@/lib/use-orgs-picker";
import { RolesTab } from "./roles-tab";
import { TeamsTab } from "./teams-tab";

// Remembered across visits so this page doesn't default to whichever org
// the API happens to return first — for a user in more than one org, that
// can easily be one with nothing configured yet, making the very first
// thing this page shows "No teams yet" even though a different org one
// click away has real data. No endpoint exists to rank orgs by how much
// team/role data they actually have (and adding one for a picker default
// is disproportionate to what this is), so "the org I was last looking
// at" is the next-best signal — falls back to the first org for a
// brand-new visit or if the remembered org isn't in the list anymore
// (left it, or it was deleted).
const LAST_ORG_STORAGE_KEY = "team-roles:last-org-id";

// Unlike Projects, there's no cross-org "all organizations" listing here —
// teams and roles are org-owned data with no endpoint that aggregates them
// across every org a user belongs to, so this page always operates on
// exactly one selected org rather than offering an "All organizations"
// option the way ProjectsSection's filter does.
export function TeamRolesSection() {
  const orgsPicker = useOrgsPicker();
  const orgs = orgsPicker.data?.items ?? [];
  const [orgId, setOrgIdState] = useState<string>("");

  function setOrgId(id: string) {
    setOrgIdState(id);
    window.localStorage.setItem(LAST_ORG_STORAGE_KEY, id);
  }

  useEffect(() => {
    if (orgId || orgs.length === 0) return;
    const remembered = window.localStorage.getItem(LAST_ORG_STORAGE_KEY);
    setOrgIdState(orgs.find((org) => org.id === remembered)?.id ?? orgs[0].id);
  }, [orgId, orgs]);

  if (orgsPicker.isLoading) {
    return (
      <div className="space-y-2">
        <div className="h-9 w-56 animate-pulse rounded bg-muted" />
        <div className="h-64 w-full animate-pulse rounded bg-muted" />
      </div>
    );
  }

  if (orgs.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border py-16 text-center">
        <Building2 className="size-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Teams and roles belong to an organization — create one first to manage them here.
        </p>
        <Button asChild size="sm">
          <Link href="/dashboard/organizations">Go to organizations</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Select value={orgId} onValueChange={setOrgId}>
        <SelectTrigger className="w-56">
          <SelectValue placeholder="Select an organization" />
        </SelectTrigger>
        <SelectContent>
          {orgs.map((org) => (
            <SelectItem key={org.id} value={org.id}>
              {org.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {orgId && (
        <Tabs key={orgId} defaultValue="teams">
          <TabsList>
            <TabsTrigger value="teams">Teams</TabsTrigger>
            <TabsTrigger value="roles">Roles</TabsTrigger>
          </TabsList>

          <TabsContent value="teams" className="mt-4">
            <TeamsTab orgId={orgId} />
          </TabsContent>

          <TabsContent value="roles" className="mt-4">
            <RolesTab orgId={orgId} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

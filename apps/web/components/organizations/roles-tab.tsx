"use client";

import { useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Shield, Trash2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiError } from "@/lib/api-client";
import {
  createRole,
  deleteRole,
  listPermissionCatalog,
  listRolePermissions,
  listRoles,
  permissionCatalogKey,
  roleKeys,
  setRolePermissions,
  updateRole,
  type Permission,
  type Role,
  type RoleScope,
} from "@/lib/roles-api";

const SCOPE_LABEL: Record<RoleScope, string> = {
  org: "Organization",
  project: "Project",
  team: "Team",
};

const EMPTY_ROLES: Role[] = [];
const EMPTY_PERMISSIONS: Permission[] = [];

function toErrorMessage(err: unknown): string {
  return err instanceof ApiError ? err.message : "Something went wrong.";
}

export function RolesTab({ orgId }: { orgId: string }) {
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [scope, setScope] = useState<RoleScope>("org");
  const [error, setError] = useState<string | null>(null);
  const [expandedRoleId, setExpandedRoleId] = useState<string | null>(null);

  const rolesQuery = useQuery({ queryKey: roleKeys.list(orgId), queryFn: () => listRoles(orgId) });
  const roles = rolesQuery.data ?? EMPTY_ROLES;

  const catalogQuery = useQuery({ queryKey: permissionCatalogKey, queryFn: listPermissionCatalog });
  const catalog = catalogQuery.data ?? EMPTY_PERMISSIONS;

  const createMutation = useMutation({
    mutationFn: () => createRole(orgId, { scope, name: name.trim() }),
    onSuccess: async (role) => {
      await queryClient.invalidateQueries({ queryKey: roleKeys.list(orgId) });
      setCreating(false);
      setName("");
      setScope("org");
      setError(null);
      toast.success(`Created role "${role.name}"`);
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (roleId: string) => deleteRole(orgId, roleId),
    onSuccess: async (_data, roleId) => {
      await queryClient.invalidateQueries({ queryKey: roleKeys.list(orgId) });
      const deletedName = roles.find((r) => r.id === roleId)?.name;
      toast.success(deletedName ? `Deleted role "${deletedName}"` : "Role deleted");
    },
    onError: (err) => {
      const message = toErrorMessage(err);
      setError(message);
      toast.error(message);
    },
  });

  const rolesByScope = useMemo(() => {
    const grouped: Record<RoleScope, Role[]> = { org: [], project: [], team: [] };
    for (const role of roles) grouped[role.scope].push(role);
    return grouped;
  }, [roles]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {roles.length > 0 ? `${roles.length} role${roles.length === 1 ? "" : "s"}` : ""}
        </p>
        <Button
          size="sm"
          onClick={() => {
            setError(null);
            setCreating(true);
          }}
        >
          <Plus className="size-4" />
          New role
        </Button>
      </div>

      {creating && (
        <div className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
          <Select value={scope} onValueChange={(v) => setScope(v as RoleScope)}>
            <SelectTrigger size="sm" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(SCOPE_LABEL) as RoleScope[]).map((s) => (
                <SelectItem key={s} value={s}>
                  {SCOPE_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Role name"
            className="h-8 flex-1"
          />
          <Button
            size="sm"
            disabled={!name.trim() || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            {createMutation.isPending ? "Creating..." : "Create"}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setCreating(false)}>
            Cancel
          </Button>
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {rolesQuery.isLoading || catalogQuery.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-9 w-full animate-pulse rounded bg-muted" />
          ))}
        </div>
      ) : (
        (Object.keys(SCOPE_LABEL) as RoleScope[]).map((s) =>
          rolesByScope[s].length === 0 ? null : (
            <div key={s} className="space-y-1.5">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {SCOPE_LABEL[s]} roles
              </h3>
              <ul className="space-y-1.5">
                {rolesByScope[s].map((role) => (
                  <RoleRow
                    key={role.id}
                    orgId={orgId}
                    role={role}
                    catalog={catalog.filter((p) => p.scope === role.scope)}
                    expanded={expandedRoleId === role.id}
                    onToggle={() => setExpandedRoleId((cur) => (cur === role.id ? null : role.id))}
                    onDelete={() => deleteMutation.mutate(role.id)}
                    deletePending={deleteMutation.isPending}
                  />
                ))}
              </ul>
            </div>
          ),
        )
      )}
    </div>
  );
}

function RoleRow({
  orgId,
  role,
  catalog,
  expanded,
  onToggle,
  onDelete,
  deletePending,
}: {
  orgId: string;
  role: Role;
  catalog: Permission[];
  expanded: boolean;
  onToggle: () => void;
  onDelete: () => void;
  deletePending: boolean;
}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(role.name);
  const [descriptionDraft, setDescriptionDraft] = useState(role.description ?? "");

  const permissionsQuery = useQuery({
    queryKey: roleKeys.permissions(role.id),
    queryFn: () => listRolePermissions(orgId, role.id),
    enabled: expanded,
  });

  const renameMutation = useMutation({
    mutationFn: () =>
      updateRole(orgId, role.id, { name: nameDraft.trim(), description: descriptionDraft.trim() || undefined }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: roleKeys.list(orgId) });
      setEditing(false);
      setError(null);
      toast.success(`Renamed to "${nameDraft.trim()}"`);
    },
    onError: (err) => {
      const message = err instanceof ApiError ? err.message : "Something went wrong.";
      setError(message);
      toast.error(message);
    },
  });

  useEffect(() => {
    if (permissionsQuery.data) setDraft(new Set(permissionsQuery.data));
  }, [permissionsQuery.data]);

  const dirty =
    permissionsQuery.data &&
    (permissionsQuery.data.length !== draft.size || permissionsQuery.data.some((k) => !draft.has(k)));

  const saveMutation = useMutation({
    mutationFn: () => setRolePermissions(orgId, role.id, Array.from(draft)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: roleKeys.permissions(role.id) });
      // A precise count, not just "Saved" — this is exactly the save that
      // needs a confirmation that actually tells you what happened:
      // wrongly checking the wrong box here (grants/revokes a real
      // permission) is easy to do and easy to miss without one.
      const before = new Set(permissionsQuery.data ?? []);
      const changed =
        [...draft].filter((key) => !before.has(key)).length + [...before].filter((key) => !draft.has(key)).length;
      toast.success(`Saved — ${changed} permission${changed === 1 ? "" : "s"} changed`);
    },
    onError: (err) => {
      const message = err instanceof ApiError ? err.message : "Something went wrong.";
      setError(message);
      toast.error(message);
    },
  });

  function toggle(key: string) {
    setDraft((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  return (
    <li className="rounded-md border border-border">
      {editing ? (
        // A real <button> can't contain <input>s (invalid HTML, and the
        // click would also fire the expand/collapse toggle) — this is a
        // sibling <div>, not nested inside one, while editing.
        <div className="space-y-2 px-3 py-2">
          <Input
            autoFocus
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
            placeholder="Role name"
            className="h-8"
          />
          <Input
            value={descriptionDraft}
            onChange={(event) => setDescriptionDraft(event.target.value)}
            placeholder="Description (optional)"
            className="h-8 text-xs"
          />
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              disabled={!nameDraft.trim() || renameMutation.isPending}
              onClick={() => renameMutation.mutate()}
            >
              {renameMutation.isPending ? "Saving..." : "Save"}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onToggle}
          className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-accent"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-sm font-medium">{role.name}</p>
              {role.isSystem && (
                <Badge variant="outline" className="gap-1">
                  <Shield className="size-3" />
                  Protected
                </Badge>
              )}
            </div>
            {role.description && <p className="truncate text-xs text-muted-foreground">{role.description}</p>}
          </div>
          {!role.isSystem && (
            <>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={(event) => {
                  event.stopPropagation();
                  setNameDraft(role.name);
                  setDescriptionDraft(role.description ?? "");
                  setEditing(true);
                }}
                aria-label={`Edit ${role.name}`}
              >
                <Pencil className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete();
                }}
                disabled={deletePending}
                aria-label={`Delete ${role.name}`}
              >
                <Trash2 className="size-4" />
              </Button>
            </>
          )}
        </button>
      )}

      {expanded && (
        <div className="space-y-3 border-t border-border px-3 py-3">
          {permissionsQuery.isLoading ? (
            <div className="h-16 animate-pulse rounded bg-muted" />
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {catalog.map((permission) => (
                <label
                  key={permission.key}
                  className="flex items-start gap-2 text-sm"
                  title={permission.description}
                >
                  <Checkbox
                    checked={draft.has(permission.key)}
                    disabled={role.isSystem}
                    onCheckedChange={() => toggle(permission.key)}
                    className="mt-0.5"
                  />
                  <span className={role.isSystem ? "text-muted-foreground" : undefined}>
                    <span className="font-mono text-xs">{permission.key}</span>
                    <span className="block text-xs text-muted-foreground">{permission.description}</span>
                  </span>
                </label>
              ))}
            </div>
          )}

          {!role.isSystem && (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                disabled={!dirty || saveMutation.isPending}
                onClick={() => saveMutation.mutate()}
              >
                {saveMutation.isPending ? "Saving..." : "Save permissions"}
              </Button>
              {error && <p className="text-sm text-destructive">{error}</p>}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

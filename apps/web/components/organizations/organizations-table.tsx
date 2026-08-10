"use client";

import Link from "next/link";
import { Pencil, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Org } from "@/lib/orgs-api";

interface OrganizationsTableProps {
  orgs: Org[];
  isLoading: boolean;
  isError: boolean;
  errorMessage: string | null;
  onRetry: () => void;
  onCreate: () => void;
  onEdit: (org: Org) => void;
  onDelete: (org: Org) => void;
}

function formatDate(value?: string): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function OrganizationsTable({
  orgs,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  onCreate,
  onEdit,
  onDelete,
}: OrganizationsTableProps) {
  if (isError) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border py-12 text-center">
        <p className="text-sm text-destructive">{errorMessage ?? "Could not load organizations."}</p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-2 rounded-lg border border-border p-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-8 w-full animate-pulse rounded bg-muted" />
        ))}
      </div>
    );
  }

  if (orgs.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-border py-12 text-center">
        <p className="text-sm text-muted-foreground">No organizations yet.</p>
        <Button size="sm" onClick={onCreate}>
          Create one
        </Button>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Slug</TableHead>
            <TableHead>Created</TableHead>
            <TableHead className="w-32 text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {orgs.map((org) => (
            <TableRow key={org.id}>
              <TableCell className="font-medium">
                <Link href={`/dashboard/organizations/${org.id}`} className="hover:underline">
                  {org.name}
                </Link>
              </TableCell>
              <TableCell className="font-mono text-xs text-muted-foreground">{org.slug}</TableCell>
              <TableCell className="text-muted-foreground">{formatDate(org.createdAt)}</TableCell>
              <TableCell className="text-right">
                <Button variant="ghost" size="icon-sm" asChild aria-label={`Open ${org.name}`}>
                  <Link href={`/dashboard/organizations/${org.id}`}>
                    <Users className="size-4" />
                  </Link>
                </Button>
                <Button variant="ghost" size="icon-sm" onClick={() => onEdit(org)} aria-label={`Edit ${org.name}`}>
                  <Pencil className="size-4" />
                </Button>
                <Button variant="ghost" size="icon-sm" onClick={() => onDelete(org)} aria-label={`Delete ${org.name}`}>
                  <Trash2 className="size-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Project } from "@/lib/projects-api";

interface LeaveProjectAlertDialogProps {
  project: Project | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isLeaving: boolean;
  error: string | null;
}

export function LeaveProjectAlertDialog({
  project,
  onOpenChange,
  onConfirm,
  isLeaving,
  error,
}: LeaveProjectAlertDialogProps) {
  return (
    <AlertDialog open={project !== null} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave {project?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            You&apos;ll lose access to this project unless someone invites you back.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <AlertDialogFooter>
          <AlertDialogCancel disabled={isLeaving}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={isLeaving} onClick={onConfirm}>
            {isLeaving ? "Leaving..." : "Leave"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

import { apiFetch, throwIfNotOk } from "./api-client";

export type TaskStatus = "todo" | "in_progress" | "done";

export interface Task {
  id: string;
  projectId: string;
  title: string;
  description?: string;
  status: TaskStatus;
  assigneeId?: string;
  dueDate?: string;
  createdAt?: string;
  updatedAt?: string;
}

export const taskKeys = {
  list: (projectId: string) => ["projects", projectId, "tasks"] as const,
};

export async function listProjectTasks(projectId: string): Promise<Task[]> {
  const res = await apiFetch(`/api/v1/projects/${projectId}/tasks`);
  await throwIfNotOk(res);
  const body = (await res.json()) as { data: Task[] };
  return body.data;
}

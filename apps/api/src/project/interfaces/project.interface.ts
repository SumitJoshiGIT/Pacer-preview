export type ProjectStatus = 'draft' | 'active' | 'archived';

export interface Project {
  id: string;
  name: string;
  description?: string;
  status: ProjectStatus;
  ownerId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ReportStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface Report {
  id: string;
  orgId: string;
  projectId?: string;
  type: string;
  status: ReportStatus;
  url?: string;
  createdAt?: string;
}

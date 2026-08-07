export type ReportStatus = 'queued' | 'processing' | 'completed' | 'failed';

export interface Report {
  id: string;
  type: string;
  status: ReportStatus;
  url?: string;
  createdAt?: string;
}

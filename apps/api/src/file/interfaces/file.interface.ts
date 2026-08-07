export interface FileResource {
  id: string;
  filename: string;
  mimeType: string;
  size: number;
  url: string;
  uploadedAt?: string;
}

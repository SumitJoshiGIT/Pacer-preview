import { redirect } from "next/navigation";

// Code Graph and Graph merged into one page (see project-explorer-section.tsx)
// — this route now just redirects old bookmarks/deep-links to /graph,
// preserving ?path= for the same "jump to this file" behavior it always had.
export default async function ProjectCodeGraphPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ path?: string }>;
}) {
  const { projectId } = await params;
  const { path } = await searchParams;

  const query = path ? `?path=${encodeURIComponent(path)}` : "";
  redirect(`/dashboard/projects/${projectId}/graph${query}`);
}

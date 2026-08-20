import { ProjectExplorerSection } from "@/components/projects/project-explorer-section";

export default async function ProjectGraphPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ path?: string }>;
}) {
  const { projectId } = await params;
  const { path } = await searchParams;

  return <ProjectExplorerSection projectId={projectId} defaultSelectedPath={path ?? null} />;
}

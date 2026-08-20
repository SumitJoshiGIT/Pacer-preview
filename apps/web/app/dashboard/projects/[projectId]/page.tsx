import { ProjectGithubSection } from "@/components/projects/project-github-section";

export default async function ProjectDashboardPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  return <ProjectGithubSection projectId={projectId} />;
}

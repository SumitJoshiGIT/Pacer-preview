import { ProjectAnalyticsSection } from "@/components/projects/project-analytics-section";

export default async function ProjectAnalyticsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  return <ProjectAnalyticsSection projectId={projectId} />;
}

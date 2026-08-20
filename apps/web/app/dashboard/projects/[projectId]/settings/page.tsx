import { ProjectSettingsSection } from "@/components/projects/project-settings-section";

export default async function ProjectSettingsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  return <ProjectSettingsSection projectId={projectId} />;
}

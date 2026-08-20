import { ProjectChatSection } from "@/components/projects/project-chat-section";

export default async function ProjectChatPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  return <ProjectChatSection projectId={projectId} />;
}

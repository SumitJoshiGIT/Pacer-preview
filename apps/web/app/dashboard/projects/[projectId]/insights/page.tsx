import { ProjectOwnershipSection } from "@/components/projects/project-ownership-section";
import { ProjectImpactSection } from "@/components/projects/project-impact-section";

export default async function ProjectInsightsPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  return (
    <div className="space-y-4">
      <ProjectOwnershipSection projectId={projectId} />
      <ProjectImpactSection projectId={projectId} />
    </div>
  );
}

import { ProjectDetailSection } from "@/components/projects/project-detail-section";

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  return (
    <main className="p-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <ProjectDetailSection projectId={projectId} />
      </div>
    </main>
  );
}

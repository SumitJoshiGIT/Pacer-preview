import { OrgDetailSection } from "@/components/organizations/org-detail-section";

export default async function OrgDetailPage({
  params,
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;

  return (
    <main className="p-8">
      <div className="mx-auto max-w-5xl space-y-8">
        <OrgDetailSection orgId={orgId} />
      </div>
    </main>
  );
}

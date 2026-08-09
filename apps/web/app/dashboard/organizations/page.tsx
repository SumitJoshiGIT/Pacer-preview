import { OrganizationsSection } from "@/components/organizations/organizations-section";

export default function OrganizationsPage() {
  return (
    <main className="p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Organizations</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Manage the organizations your projects belong to.
          </p>
        </header>
        <OrganizationsSection />
      </div>
    </main>
  );
}

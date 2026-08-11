import { TeamRolesSection } from "@/components/organizations/team-roles-section";

export default function TeamRolesPage() {
  return (
    <main className="p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Team & Roles</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Manage an organization&apos;s teams and the custom roles that govern their permissions.
          </p>
        </header>
        <TeamRolesSection />
      </div>
    </main>
  );
}

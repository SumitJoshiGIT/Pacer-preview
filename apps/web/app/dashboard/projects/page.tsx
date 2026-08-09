import { ProjectsSection } from "@/components/projects/projects-section";

export default function ProjectsPage() {
  return (
    <main className="p-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Track and manage projects across your organizations.
          </p>
        </header>
        <ProjectsSection />
      </div>
    </main>
  );
}

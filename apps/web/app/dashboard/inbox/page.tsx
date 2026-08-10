import { NotificationList } from "@/components/notifications/notification-list";

export default function InboxPage() {
  return (
    <main className="p-8">
      <div className="mx-auto max-w-2xl space-y-8">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Organization and project invitations, plus anything else worth your attention.
          </p>
        </header>
        <div className="rounded-lg border border-border">
          <NotificationList />
        </div>
      </div>
    </main>
  );
}

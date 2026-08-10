import { ProfileSection } from "../../../components/settings/profile-section";
import { HandleSection } from "../../../components/settings/handle-section";
import { SecuritySection } from "../../../components/settings/security-section";
import { ConnectedAccountsSection } from "../../../components/settings/connected-accounts-section";
import { SessionsSection } from "../../../components/settings/sessions-section";

export default function SettingsPage() {
  return (
    <main className="p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <header>
          <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Manage your profile, security, and connected accounts.</p>
        </header>

        <ProfileSection />
        <HandleSection />
        <SecuritySection />
        <ConnectedAccountsSection />
        <SessionsSection />
      </div>
    </main>
  );
}

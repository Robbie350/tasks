import { AppHeader } from "@/components/app-header";
import { PrefsSync } from "@/components/prefs-sync";
import { RealtimeRefresher } from "@/components/realtime-refresher";
import { requireProfile } from "@/lib/auth";

// Every page in (app) requires an active, signed-in user.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  return (
    <div className="app-shell min-h-screen">
      <AppHeader profile={profile} />
      <RealtimeRefresher userId={profile.id} />
      <PrefsSync theme={profile.theme} accent={profile.accent} density={profile.density} textSize={profile.textSize} />
      {children}
    </div>
  );
}

import { redirect } from "next/navigation";

import { getProfile } from "@/application/get-profile";
import { getReminderSettings } from "@/application/reminder-settings";
import { BackHeader } from "@/components/game/back-header";
import { IPhoneRemindersCard } from "@/components/shell/install-prompt";
import { createSupabaseProfileRepository, createSupabaseReminderSettingsRepository } from "@/infra";

import { messages } from "../../messages.fr";
import { getCurrentUser, getSessionClient } from "../../session";
import { RemindersForm } from "./reminders-form";

/** « Mes rappels » (#681): which reminders the player gets, how early, and when not. */
export default async function RemindersPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/profil/rappels")}`);
  const client = await getSessionClient();
  const profile = await getProfile({ profiles: createSupabaseProfileRepository(client) }).execute({
    userId: user.userId,
  });
  if (!profile) redirect(`/bienvenue?next=${encodeURIComponent("/profil/rappels")}`);
  const settings = await getReminderSettings({
    settings: createSupabaseReminderSettingsRepository(client),
  }).execute();

  return (
    <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-4 py-4">
      <BackHeader
        href="/profil/reglages"
        label={messages.reminders.back}
        title={messages.reminders.title}
        subtitle={messages.reminders.subtitle}
      />
      <div className="flex flex-col gap-4">
        <IPhoneRemindersCard />
        <RemindersForm initial={{ settings, saved: false, error: null }} />
      </div>
    </main>
  );
}

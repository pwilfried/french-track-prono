import Link from "next/link";
import { redirect } from "next/navigation";

import { getProfile } from "@/application/get-profile";
import { getReminderSettings } from "@/application/reminder-settings";
import { getPlayerDetails } from "@/application/player-details";
import { NotificationOptIn } from "@/components/account/notification-opt-in";
import { SubmitButton } from "@/components/account/submit-button";
import { InstallEntry } from "@/components/shell/install-prompt";
import { SHOWN_REMINDER_FAMILIES } from "@/domain/reminders";
import {
  createSupabasePlayerDetailsRepository,
  createSupabaseReminderSettingsRepository,
} from "@/infra";

import { messages } from "../../messages.fr";
import {
  hasNotificationsAction,
  turnOffNotificationsAction,
  turnOnNotificationsAction,
} from "../../push-actions";
import { readOr } from "../../read-or";
import { getCurrentUser, getSessionClient, getSessionProfiles } from "../../session";
import { BackHeader } from "@/components/game/back-header";
import {
  Bell,
  Book,
  Bulb,
  ChevronRight,
  DocCheck,
  IdCard,
  Lock,
  Mail,
  PlayCircle,
  Runner,
  Shelter,
  Shirt,
} from "@/components/game/icons";
import { SECTION_TITLE } from "@/components/game/section-title";

const text = messages.settings;
const CARD = "flex flex-col divide-y divide-border rounded-card border border-border bg-card";
const ROW = "flex min-h-[60px] items-center gap-3 px-4 py-2";

function Group({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className={`${SECTION_TITLE} px-1`}>
        {title}
      </h2>
      <div className={CARD}>{children}</div>
    </section>
  );
}

/** One setting (#1490): a line icon, the label, its value under it, a chevron on the right. */
function SettingRow({
  icon: IconComponent,
  label,
  value,
  href,
}: {
  icon: (props: { className?: string }) => React.ReactNode;
  label: string;
  value?: string;
  href: string;
}) {
  return (
    <Link href={href} className={ROW}>
      <IconComponent className="size-6 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{label}</span>
        {value && (
          <span className="block text-sm text-muted-foreground [overflow-wrap:anywhere]">
            {value}
          </span>
        )}
      </span>
      <ChevronRight className="size-5 shrink-0" />
    </Link>
  );
}

/** « Réglages » (#1137): the account, the notifications and the app, out of the profile. */
export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) redirect(`/connexion?next=${encodeURIComponent("/profil/reglages")}`);
  const client = await getSessionClient();
  const profile = await getProfile({ profiles: await getSessionProfiles() }).execute({
    userId: user.userId,
  });
  if (!profile) redirect(`/bienvenue?next=${encodeURIComponent("/profil/reglages")}`);
  const [details, reminders] = await Promise.all([
    readOr(
      "settings details",
      getPlayerDetails({ details: createSupabasePlayerDetailsRepository(client) }).execute({
        userId: user.userId,
      }),
      null,
    ),
    readOr(
      "settings reminders",
      getReminderSettings({
        settings: createSupabaseReminderSettingsRepository(client),
      }).execute(),
      null,
    ),
  ]);
  const on = reminders
    ? SHOWN_REMINDER_FAMILIES.filter((family) => reminders.families[family]).length
    : null;

  return (
    <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 py-4">
      <BackHeader href="/profil" label={text.back} title={text.title} />

      <Group id="settings-account" title={text.account}>
        <SettingRow
          icon={IdCard}
          label={text.pseudo}
          value={profile.pseudo}
          href="/profil/modifier"
        />
        <SettingRow
          icon={Shirt}
          label={text.outfit}
          value={text.outfitValue(profile.bib.number)}
          href="/profil/tenue"
        />
        <SettingRow
          icon={Shelter}
          label={text.club}
          value={
            details?.club ? text.clubValue(details.club.name, details.club.validated) : text.noClub
          }
          href="/profil/modifier"
        />
        <SettingRow
          icon={Mail}
          label={text.email}
          value={`${user.email}, ${text.private}`}
          href="/profil/email"
        />
        <SettingRow
          icon={Runner}
          label={text.disciplines}
          value={text.disciplinesValue(details?.disciplines ?? [])}
          href="/profil/modifier?section=discipline"
        />
      </Group>

      <Group id="settings-notifications" title={text.notifications}>
        <NotificationOptIn
          layout="row"
          turnOn={turnOnNotificationsAction}
          turnOff={turnOffNotificationsAction}
          isSaved={hasNotificationsAction}
        />
        <SettingRow
          icon={Bell}
          label={text.reminders}
          value={
            on !== null ? text.remindersSummary(on, SHOWN_REMINDER_FAMILIES.length) : undefined
          }
          href="/profil/rappels"
        />
      </Group>

      <Group id="settings-app" title={text.app}>
        <InstallEntry grouped />
        <SettingRow icon={Book} label={text.rules} href="/regles" />
        <SettingRow icon={DocCheck} label={text.consents} href="/profil/consentements" />
        <SettingRow
          icon={PlayCircle}
          label={text.replayTour}
          href="/visite?revoir=1&next=%2Fprofil%2Freglages"
        />
        <SettingRow icon={Bulb} label={messages.suggestions.settingsEntry} href="/profil/idee" />
      </Group>

      <p className="flex items-start gap-3 px-1 text-sm text-muted-foreground">
        <Lock className="mt-0.5 size-5 shrink-0" />
        {text.privacy}
      </p>
      <form action="/auth/sign-out" method="post">
        <SubmitButton variant="outline" pendingLabel={text.signingOut} navigates>
          {text.signOut}
        </SubmitButton>
      </form>
      <Link
        href="/profil/supprimer"
        className="flex min-h-11 items-center justify-center text-sm font-semibold text-accent-text underline underline-offset-4"
      >
        {text.deleteLink}
      </Link>
    </main>
  );
}

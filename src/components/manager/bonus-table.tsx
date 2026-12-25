import { messages } from "@/app/messages.fr";
import { MANAGER_BONUSES, type ManagerRules } from "@/domain/manager-rules";

const text = messages.manager;

/**
 * The bonuses of a Manager athlete, one line each: shared by « Règles de la ligue » (#1036) and
 * « Comment jouer » (#2105), so the two never tell two versions.
 */
export function BonusTable({ bonuses }: { bonuses: ManagerRules["bonuses"] }) {
  return (
    <table className="w-full text-sm">
      <caption className="pb-1 text-left text-xs font-semibold text-muted-foreground">
        {text.bonusTable}
      </caption>
      <tbody>
        {MANAGER_BONUSES.filter((b) => bonuses[b] > 0).map((b) => (
          <tr key={b} className="border-b border-border last:border-0">
            <th scope="row" className="py-1.5 pr-2 text-left font-normal">
              {text.bonusName[b]}
            </th>
            <td className="py-1.5 text-right font-game font-bold tabular-nums text-gold-ink">
              {text.bonusValue(bonuses[b])}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

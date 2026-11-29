# Triage Labels

The skills speak in terms of seven canonical triage roles: two category roles and five state roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in supermatt | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `bug`                      | `bug`                | Something is broken                      |
| `enhancement`              | `feature`            | New feature or improvement               |
| `needs-triage`             | `needs-human`        | Maintainer needs to evaluate this issue  |
| `needs-info`               | `agent:needs-answer` | Waiting on reporter for more information |
| `ready-for-agent`          | `agent:ready`        | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `needs-human`        | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the `ready-for-agent` triage label"), use the corresponding label string from this table.

Edit the right-hand column to match whatever vocabulary you actually use.

Ici, `needs-triage` et `ready-for-human` donnent tous deux `needs-human` : la chaîne d'agents ne prend pas une issue qui le porte, et le propriétaire la tranche.

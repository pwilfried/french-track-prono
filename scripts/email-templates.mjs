// The e-mails of the « Jeu » direction (#2598): the four Supabase templates and the
// inactive-account e-mail, drawn from the same blocks. Tables and inline styles only; pictures are
// PNG files served by the site (public/brand/email/), no web font, no tracked link.
// After a change here: node scripts/email-templates.mjs (writes supabase/templates/).
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SANS = "Inter,Arial,sans-serif";
const TITLE = "'Barlow Condensed','Arial Narrow',Arial,sans-serif";
const NAVY = "#052B5C";
const MUTED = "#4A5A78";
const CREAM = "#FDFBF5";
const SAND = "#F1EDE1";
const RED = "#E03020";
const CONTACT = "frenchtrackprono@gmail.com";

// A phone in dark mode: the classes below repaint the blocks. Mail apps that drop this <style>
// keep the light e-mail.
const DARK = `@media (prefers-color-scheme: dark) {
  .page { background: ${NAVY} !important; }
  .band { background: #041F45 !important; }
  .ink { color: #F8F8F8 !important; }
  .muted { color: #B7C6E0 !important; }
  .navy-button { background: #F8F8F8 !important; }
  .navy-button a { color: ${NAVY} !important; }
}`;

const text = (size, line, colour) =>
  `font-family:${SANS};font-size:${size}px;line-height:${line}px;color:${colour}`;

const table = (rows, style = "", attributes = "") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"${attributes}${style && ` style="${style}"`}>
${rows}
</table>`;

const row = (content, style = "", attributes = "") =>
  `<tr><td${attributes}${style && ` style="${style}"`}>${content}</td></tr>`;

const paragraph = (content, { size = 16, line = 24, muted = false, top = 12 } = {}) =>
  `<p class="${muted ? "muted" : "ink"}" style="margin:${top}px 0 0;${text(size, line, muted ? MUTED : NAVY)}">${content}</p>`;

const heading = (content) =>
  `<h1 class="ink" style="margin:0;font-family:${TITLE};font-weight:900;font-size:36px;line-height:38px;text-transform:uppercase;color:${NAVY}">${content}</h1>`;

const picture = (site, name, alt) =>
  row(
    `<img src="${site}/brand/email/${name}.png" alt="${alt}" width="480" style="display:block;width:100%;max-width:480px;height:auto;border:0;${text(14, 20, "#FFFFFF")}">`,
    `background:${NAVY}`,
    ` bgcolor="${NAVY}"`,
  );

const button = (href, label, { navy = false, top = 20 } = {}) => {
  const colour = navy ? NAVY : RED;
  return table(
    row(
      `<a href="${href}" style="display:block;padding:14px 16px;${text(17, 24, "#FFFFFF")};font-weight:700;text-decoration:none">${label}</a>`,
      `background:${colour};border-radius:14px;text-align:center${navy ? "" : ";border-bottom:5px solid #9E1F14"}`,
      ` align="center" bgcolor="${colour}"${navy ? ' class="navy-button"' : ""}`,
    ),
    `margin-top:${top}px;border-collapse:separate`,
  );
};

/** The code on its bib. It stays white in dark mode. */
const bib = (label) =>
  table(
    [
      row(
        "&nbsp;",
        `height:14px;line-height:14px;font-size:1px;background:${RED}`,
        ` bgcolor="${RED}"`,
      ),
      row(label, `padding:14px 8px 0;${text(14, 20, MUTED)};font-weight:600`, ' align="center"'),
      row(
        "{{ .Token }}",
        `padding:2px 0 14px 6px;font-family:${TITLE};font-weight:900;font-size:56px;line-height:64px;letter-spacing:6px;color:#111214`,
        ' align="center"',
      ),
    ].join("\n"),
    "margin-top:20px;background:#FFFFFF;border:2px solid #D6CFBB;border-radius:14px;border-collapse:separate;overflow:hidden",
    ' bgcolor="#FFFFFF"',
  );

const card = (rows) =>
  table(
    rows,
    "margin-top:20px;background:#FFFFFF;border:1px solid #E0D9C6;border-radius:14px;border-collapse:separate",
    ' bgcolor="#FFFFFF"',
  );

const body = (content) => row(content, "padding:24px 24px 28px");

/** The whole page: the hidden preview line, the blocks, then why this e-mail and who sends it. */
function layout({ site, title, preview, blocks, why }) {
  const footer = row(
    `${why}<p style="margin:12px 0 0">French Track Prono, le jeu du podcast FrenchTrack<br><a href="${site}/confidentialite" class="muted" style="color:${MUTED};text-decoration:underline">Confidentialité</a></p>`,
    `padding:20px 24px 28px;${text(13, 20, MUTED)}`,
    ' class="muted"',
  );
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${title}</title>
<style>
${DARK}
</style>
</head>
<body class="page" style="margin:0;padding:0;background:${CREAM}">
<div data-preview style="display:none;max-height:0;overflow:hidden;mso-hide:all">${preview}</div>
${table(
  row(
    table(
      [...blocks, footer].join("\n"),
      "max-width:480px;margin:0 auto;text-align:left",
      ' align="center"',
    ),
    "",
    ' align="center"',
  ),
  `background:${CREAM}`,
  ` class="page" bgcolor="${CREAM}"`,
)}
</body>
</html>
`;
}

const SITE_URL = "{{ .SiteURL }}";

const installTitle = (content) =>
  `<h2 class="ink" style="margin:0;font-family:${TITLE};font-weight:900;font-size:26px;line-height:28px;text-transform:uppercase;color:${NAVY}">${content}</h2>`;

const installBlock = (content) =>
  row(content, `padding:24px;background:${SAND}`, ` class="band" bgcolor="${SAND}"`);

// What the app brings, said the same way by both sign-in e-mails.
const INSTALL_BENEFITS =
  "tes pronos s'ouvrent en un geste, et tu peux recevoir un rappel avant le verrou. Gratuit, sans passer par un store.";

const installText = (content) =>
  `${paragraph(content, { size: 15, line: 22, muted: true })}
${button(`${SITE_URL}/installer`, "Installer l'appli", { navy: true, top: 16 })}`;

function signIn({
  title,
  preview,
  picture: [name, alt],
  h1,
  intro,
  label,
  action,
  after = [],
  install,
}) {
  return layout({
    site: SITE_URL,
    title,
    preview,
    blocks: [
      picture(SITE_URL, name, alt),
      body(
        [
          heading(h1),
          paragraph(intro),
          bib(label),
          paragraph(
            "Garde-le pour toi : on ne te le demandera jamais par message ni au téléphone.",
            {
              size: 14,
              line: 21,
              muted: true,
            },
          ),
          button(`${SITE_URL}/auth/callback?token_hash={{ .TokenHash }}&type=email`, action),
          ...after,
        ].join("\n"),
      ),
      ...install,
    ],
    why: "Tu n'as rien demandé ? Ignore ce message : personne n'entre sans ce code.",
  });
}

const returning = () =>
  signIn({
    title: "Ton code de connexion French Track Prono",
    preview: "Valable 10 minutes. Garde-le pour toi.",
    picture: ["connexion", "French Track Prono"],
    h1: "À vos marques",
    intro: "Saisis ce code là où tu te connectes. Il est valable 10 minutes.",
    label: "Ton code de connexion",
    action: "Me connecter",
    after: [
      paragraph("L'appli est déjà sur ton iPhone ? Utilise le code, car le bouton ouvre Safari.", {
        size: 14,
        line: 21,
        muted: true,
      }),
    ],
    install: [
      installBlock(
        `${table(
          `<tr><td width="72" style="width:72px"><img src="${SITE_URL}/icons/icon-192.png" alt="" width="56" height="56" style="display:block;width:56px;height:56px;border:0;border-radius:13px"></td><td>${installTitle("L'appli sur ton écran d'accueil")}</td></tr>`,
        )}
${installText(`T${INSTALL_BENEFITS.slice(1)}`)}`,
      ),
    ],
  });

const newcomer = () =>
  signIn({
    title: "Bienvenue, ton dossard t'attend",
    preview: "Il manque quelqu'un sur la ligne de départ.",
    picture: ["bienvenue", "Quatre athlètes sur la ligne de départ et un dossard libre, le tien"],
    h1: "Ton dossard t'attend",
    intro:
      "Il manque quelqu'un sur la ligne de départ. Saisis ce code et choisis ton pseudo. Il est valable 10 minutes.",
    label: "Ton code pour entrer",
    action: "Entrer dans le jeu",
    install: [
      picture(SITE_URL, "ecran", "French Track Prono sur l'écran d'accueil d'un téléphone"),
      installBlock(
        `${installTitle("Garde le jeu sous le pouce")}
${installText(`Installe l'appli sur ton écran d'accueil : ${INSTALL_BENEFITS}`)}`,
      ),
    ],
  });

function emailChange() {
  const address = (label, value, style) =>
    row(
      `<div style="${text(13, 18, MUTED)}">${label}</div><div style="${text(16, 22, NAVY)};font-weight:600;word-break:break-word">${value}</div>`,
      `padding:12px 16px${style}`,
    );
  return layout({
    site: SITE_URL,
    title: "Confirme ton changement d'adresse French Track Prono",
    preview: "Un code part à chacune des deux adresses.",
    blocks: [
      picture(SITE_URL, "adresse", "Un témoin de relais passe d'une main à l'autre"),
      body(
        [
          heading("Tu passes le témoin"),
          paragraph("Tu as demandé à changer l'adresse avec laquelle tu te connectes."),
          card(
            [
              address("Aujourd'hui", "{{ .Email }}", ""),
              address("Bientôt", "{{ .NewEmail }}", ";border-top:1px solid #E0D9C6"),
            ].join("\n"),
          ),
          paragraph(
            "Un code différent part à chacune des deux. Saisis celui-ci sur ton profil, à l'étape qui le demande.",
          ),
          bib("Code de cette adresse"),
          paragraph("Valable 10 minutes. Garde-le pour toi.", { size: 14, line: 21, muted: true }),
        ].join("\n"),
      ),
    ],
    why: "Tu n'as rien demandé ? Ignore ce message : ton adresse ne change pas sans les deux codes.",
  });
}

function emailChanged() {
  return layout({
    site: SITE_URL,
    title: "Ton adresse e-mail French Track Prono a changé",
    preview: "Ce n'était pas toi ? Écris-nous vite.",
    blocks: [
      row(
        "French Track Prono",
        `padding:18px 24px;background:${NAVY};border-bottom:6px solid ${RED};font-family:${TITLE};font-weight:900;font-size:24px;line-height:24px;text-transform:uppercase;color:#FFFFFF`,
        ` bgcolor="${NAVY}"`,
      ),
      body(
        [
          heading("Ton adresse a changé"),
          paragraph(
            'Tu te connectes désormais avec <strong style="word-break:break-word">{{ .Email }}</strong>.',
          ),
          paragraph("C'était toi ? Rien à faire."),
          card(
            row(
              `<div style="${text(18, 24, NAVY)};font-weight:700">Ce n'était pas toi ?</div>
<p style="margin:6px 0 0;${text(16, 24, NAVY)}">Écris-nous vite depuis cette adresse-ci : on t'aide à récupérer ton compte.</p>
${button(`mailto:${CONTACT}`, "Nous écrire")}
<p style="margin:12px 0 0;${text(14, 21, MUTED)};word-break:break-word">${CONTACT}</p>`,
              "padding:20px",
            ),
          ),
        ].join("\n"),
      ),
    ],
    why: "On t'écrit ici parce que cette adresse était liée à ton compte.",
  });
}

const escape = (value) =>
  value.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c,
  );

/**
 * The warning before an inactive account is deleted (scripts/inactive-accounts.mjs).
 * @param {{ pseudo: string, site: string }} player the nickname and the site address
 */
export function inactiveEmail({ pseudo, site }) {
  const subject = "Ton compte French Track Prono sera bientôt supprimé";
  return {
    subject,
    html: layout({
      site,
      title: subject,
      preview: "Une connexion suffit pour le garder.",
      blocks: [
        picture(site, "vestiaire", "Ton maillot, encore accroché au vestiaire"),
        body(
          [
            heading("Ton maillot est encore au vestiaire"),
            paragraph(`${escape(pseudo)}, aucune connexion depuis bientôt 2 ans.`),
            paragraph(
              "<strong>Sans nouvelle de toi, ton compte et tes pronos seront supprimés dans un mois.</strong>",
            ),
            paragraph("Pour tout garder, il suffit de te connecter une fois."),
            button(`${site}/connexion`, "Garder mon compte"),
          ].join("\n"),
        ),
      ],
      why: "On ne garde pas les comptes qui ne servent plus, comme annoncé dans notre politique de confidentialité.",
    }),
  };
}

/** Each Supabase template: its file, its subject and its section of supabase/config.toml. */
export const supabaseTemplates = [
  {
    file: "sign_in.html",
    subject: "Ton code de connexion French Track Prono",
    section: "template.magic_link",
    html: returning(),
  },
  {
    file: "first_sign_in.html",
    subject: "Bienvenue, ton dossard t'attend",
    section: "template.confirmation",
    html: newcomer(),
  },
  {
    file: "email_change.html",
    subject: "Confirme ton changement d'adresse French Track Prono",
    section: "template.email_change",
    html: emailChange(),
  },
  {
    file: "email_changed_notification.html",
    subject: "Ton adresse e-mail French Track Prono a changé",
    section: "notification.email_changed",
    html: emailChanged(),
  },
];

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const { file, html } of supabaseTemplates) {
    writeFileSync(join(import.meta.dirname, "../supabase/templates", file), html);
  }
}

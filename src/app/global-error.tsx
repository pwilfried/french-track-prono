"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect, useState } from "react";

import { isNewVersionError } from "@/lib/new-version";

import { messages } from "./messages.fr";

// Inline on purpose: when this page shows, the stylesheet or fonts may not have loaded.
const STYLE = `
  :root { --bg: #fdfbf5; --fg: #052b5c; --muted: #4a5a78; --btn: #c42818; }
  @media (prefers-color-scheme: dark) { :root { --bg: #052b5c; --fg: #fdfbf5; --muted: #b8c6de; --btn: #e03020; } }
  body { margin: 0; min-height: 100dvh; display: grid; place-items: center; padding: 16px;
    background: var(--bg); color: var(--fg); font-family: system-ui, sans-serif; text-align: center; }
  main { max-width: 22rem; display: flex; flex-direction: column; gap: 16px; }
  h1 { margin: 0; font-size: 1.9rem; line-height: 1.1; font-weight: 900; }
  p { margin: 0; color: var(--muted); line-height: 1.5; }
  button { min-height: 48px; border: 0; border-radius: 12px; padding: 0 24px; background: var(--btn);
    color: #fff; font: inherit; font-size: 1.1rem; font-weight: 800; box-shadow: 0 4px 0 #9e1f14; cursor: pointer; }
  button:disabled { opacity: 0.6; cursor: default; }
`;

/**
 * Last resort when even the layout fails: the error goes to Sentry (#195). The button loads the whole
 * page again: rendering the same page again (`reset`) could never recover one left open during a
 * release, whose actions the server no longer knows (#2652).
 */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  const [loading, setLoading] = useState(false);
  const text = isNewVersionError(error) ? messages.newVersion : messages.globalError;
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="fr">
      <head>
        <meta name="color-scheme" content="light dark" />
        <style>{STYLE}</style>
      </head>
      <body>
        <main>
          <h1>{text.title}</h1>
          <p>{text.body}</p>
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              window.location.reload();
            }}
          >
            {loading ? text.reloading : text.reload}
          </button>
        </main>
      </body>
    </html>
  );
}

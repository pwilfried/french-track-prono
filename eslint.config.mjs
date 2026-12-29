import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // #2959: a player's form whose sending the network cuts must keep the screen. The three components
  // left out catch the error themselves; the back-office is not converted yet.
  {
    files: ["src/**/*.tsx"],
    ignores: [
      "src/app/admin/**",
      "src/components/admin/**",
      "src/app/competitions/program-alert-button.tsx",
      "src/components/reveal/reaction-bar.tsx",
      "src/components/sanctions/sanction-notices.tsx",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react",
              importNames: ["useActionState"],
              message: "Use useSafeActionState (src/lib/use-safe-action-state.ts).",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "storybook-static/**",
    // Deno code (Edge Functions): `npm:` imports and the Deno global.
    "supabase/functions/push-notifications/**",
  ]),
]);

export default eslintConfig;

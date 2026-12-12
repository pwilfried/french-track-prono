import type { Preview } from "@storybook/nextjs-vite";

import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource/barlow-condensed/900.css";
import "../src/app/globals.css";

const preview: Preview = {
  parameters: { layout: "fullscreen" },
};

export default preview;

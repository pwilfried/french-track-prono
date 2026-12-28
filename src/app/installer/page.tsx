import type { Metadata } from "next";

import { InstallPage } from "@/components/shell/install-page";

import { messages } from "../messages.fr";

export const metadata: Metadata = { title: messages.install.page.title };

/** « Installe l'appli » (#2596): public, the steps of the phone in hand. */
export default function Page() {
  return <InstallPage />;
}

import type { Metadata } from "next";

import { LegalPage } from "@/components/legal/legal-page";

import { messages } from "../messages.fr";

export const metadata: Metadata = { title: messages.legal.terms.title };

export default function TermsPage() {
  return <LegalPage {...messages.legal.terms} />;
}

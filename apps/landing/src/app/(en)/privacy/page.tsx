import type { Metadata } from "next";
import { DocPage } from "@/components/doc-page";
import { privacyPage } from "@/content/privacy";
import { getDictionary } from "@/i18n";

export const metadata: Metadata = {
  title: getDictionary("en").meta.privacyTitle,
  description: getDictionary("en").meta.description,
  alternates: { languages: { en: "/privacy", "zh-CN": "/zh/privacy" } },
};

export default function Page() {
  return <DocPage locale="en" path="/privacy" content={privacyPage.en} />;
}

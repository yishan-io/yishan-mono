import { DocPage } from "@/components/doc-page";
import { privacyPage } from "@/content/privacy";
import { getDictionary } from "@/i18n";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: getDictionary("zh").meta.privacyTitle,
  description: getDictionary("zh").meta.description,
  alternates: { languages: { en: "/privacy", "zh-CN": "/zh/privacy" } },
};

export default function Page() {
  return <DocPage locale="zh" path="/privacy" content={privacyPage.zh} />;
}

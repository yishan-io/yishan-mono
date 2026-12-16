import type { Metadata } from "next";
import { DocPage } from "@/components/doc-page";
import { aboutPage } from "@/content/about";
import { getDictionary } from "@/i18n";

export const metadata: Metadata = {
  title: getDictionary("zh").meta.aboutTitle,
  description: getDictionary("zh").meta.description,
  alternates: { languages: { en: "/about", "zh-CN": "/zh/about" } },
};

export default function Page() {
  return <DocPage locale="zh" path="/about" content={aboutPage.zh} />;
}

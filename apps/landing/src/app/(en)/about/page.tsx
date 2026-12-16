import { DocPage } from "@/components/doc-page";
import { aboutPage } from "@/content/about";
import { getDictionary } from "@/i18n";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: getDictionary("en").meta.aboutTitle,
  description: getDictionary("en").meta.description,
  alternates: { languages: { en: "/about", "zh-CN": "/zh/about" } },
};

export default function Page() {
  return <DocPage locale="en" path="/about" content={aboutPage.en} />;
}

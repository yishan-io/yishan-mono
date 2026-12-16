import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";
import { getDictionary } from "@/i18n";

export const metadata: Metadata = {
  title: getDictionary("zh").meta.title,
  description: getDictionary("zh").meta.description,
  alternates: { languages: { en: "/", "zh-CN": "/zh" } },
};

export default function Page() {
  return <LandingPage locale="zh" />;
}

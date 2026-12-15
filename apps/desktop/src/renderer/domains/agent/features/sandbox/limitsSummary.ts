import type { TFunction } from "i18next";
import type { ProjectLimits, SandboxSettings } from "../../queries/sandboxPreference";

/**
 * One line of what a level sets, such as "Writes: Block · 2 more folders". The default names both modes; a project
 * only what it changes.
 */
export function summarizeLimits(limits: SandboxSettings | ProjectLimits | undefined, t: TFunction): string {
  if (!limits) return "";
  const { write, network } = limits;
  const modeName = (mode: string) => t(`settings.sandbox.mode.options.${mode}`);
  const parts: string[] = [];
  if (write.mode) parts.push(t("settings.agentLimits.summary.write", { mode: modeName(write.mode) }));
  if (write.folders.length > 0) parts.push(t("settings.agentLimits.summary.folders", { count: write.folders.length }));
  if (network.mode) parts.push(t("settings.agentLimits.summary.network", { mode: modeName(network.mode) }));
  if (network.domains.length > 0) {
    parts.push(t("settings.agentLimits.summary.domains", { count: network.domains.length }));
  }
  return parts.join(" · ");
}

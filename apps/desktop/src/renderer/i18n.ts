import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import enAgentChat from "./locales/en/agentChat.json";
import enApp from "./locales/en/app.json";
import enCommon from "./locales/en/common.json";
import enComposer from "./locales/en/composer.json";
import enDaemon from "./locales/en/daemon.json";
import enFiles from "./locales/en/files.json";
import enKeybindings from "./locales/en/keybindings.json";
import enLaunch from "./locales/en/launch.json";
import enLayout from "./locales/en/layout.json";
import enLocalTask from "./locales/en/localTask.json";
import enNativeMenu from "./locales/en/nativeMenu.json";
import enOnboarding from "./locales/en/onboarding.json";
import enOrg from "./locales/en/org.json";
import enOverview from "./locales/en/overview.json";
import enProject from "./locales/en/project.json";
import enRepo from "./locales/en/repo.json";
import enRouting from "./locales/en/routing.json";
import enScheduledJob from "./locales/en/scheduledJob.json";
import enSettings from "./locales/en/settings.json";
import enSubscriptionUsage from "./locales/en/subscriptionUsage.json";
import enTabs from "./locales/en/tabs.json";
import enTerminal from "./locales/en/terminal.json";
import enWorkspace from "./locales/en/workspace.json";
import zhAgentChat from "./locales/zh/agentChat.json";
import zhApp from "./locales/zh/app.json";
import zhCommon from "./locales/zh/common.json";
import zhComposer from "./locales/zh/composer.json";
import zhDaemon from "./locales/zh/daemon.json";
import zhFiles from "./locales/zh/files.json";
import zhKeybindings from "./locales/zh/keybindings.json";
import zhLaunch from "./locales/zh/launch.json";
import zhLayout from "./locales/zh/layout.json";
import zhLocalTask from "./locales/zh/localTask.json";
import zhNativeMenu from "./locales/zh/nativeMenu.json";
import zhOnboarding from "./locales/zh/onboarding.json";
import zhOrg from "./locales/zh/org.json";
import zhOverview from "./locales/zh/overview.json";
import zhProject from "./locales/zh/project.json";
import zhRepo from "./locales/zh/repo.json";
import zhRouting from "./locales/zh/routing.json";
import zhScheduledJob from "./locales/zh/scheduledJob.json";
import zhSettings from "./locales/zh/settings.json";
import zhSubscriptionUsage from "./locales/zh/subscriptionUsage.json";
import zhTabs from "./locales/zh/tabs.json";
import zhTerminal from "./locales/zh/terminal.json";
import zhWorkspace from "./locales/zh/workspace.json";

export const SUPPORTED_LANGUAGE_CODES = ["en", "zh"] as const;
export type SupportedLanguageCode = (typeof SUPPORTED_LANGUAGE_CODES)[number];

/** The supported language closest to the system one. */
export function getSystemLanguage(): SupportedLanguageCode {
  const language = typeof window === "undefined" ? "en" : window.navigator.language.toLowerCase();
  return SUPPORTED_LANGUAGE_CODES.find((code) => language.startsWith(code)) ?? "en";
}

const I18N_NAMESPACES = [
  "agentChat",
  "app",
  "common",
  "composer",
  "daemon",
  "files",
  "keybindings",
  "launch",
  "layout",
  "localTask",
  "nativeMenu",
  "onboarding",
  "org",
  "overview",
  "project",
  "repo",
  "routing",
  "scheduledJob",
  "settings",
  "subscriptionUsage",
  "tabs",
  "terminal",
  "workspace",
] as const;

const I18N_FALLBACK_NAMESPACES = I18N_NAMESPACES.filter((namespace) => namespace !== "common");

export const resources = {
  en: {
    agentChat: enAgentChat,
    app: enApp,
    common: enCommon,
    composer: enComposer,
    daemon: enDaemon,
    files: enFiles,
    keybindings: enKeybindings,
    launch: enLaunch,
    layout: enLayout,
    localTask: enLocalTask,
    nativeMenu: enNativeMenu,
    onboarding: enOnboarding,
    org: enOrg,
    overview: enOverview,
    project: enProject,
    repo: enRepo,
    routing: enRouting,
    scheduledJob: enScheduledJob,
    settings: enSettings,
    subscriptionUsage: enSubscriptionUsage,
    tabs: enTabs,
    terminal: enTerminal,
    workspace: enWorkspace,
  },
  zh: {
    agentChat: zhAgentChat,
    app: zhApp,
    common: zhCommon,
    composer: zhComposer,
    daemon: zhDaemon,
    files: zhFiles,
    keybindings: zhKeybindings,
    launch: zhLaunch,
    layout: zhLayout,
    localTask: zhLocalTask,
    nativeMenu: zhNativeMenu,
    onboarding: zhOnboarding,
    org: zhOrg,
    overview: zhOverview,
    project: zhProject,
    repo: zhRepo,
    routing: zhRouting,
    scheduledJob: zhScheduledJob,
    settings: zhSettings,
    subscriptionUsage: zhSubscriptionUsage,
    tabs: zhTabs,
    terminal: zhTerminal,
    workspace: zhWorkspace,
  },
} as const;

export const i18n = i18next.createInstance();

/** Initializes the app-wide i18next instance. Called explicitly by the renderer entry. */
export function initI18n() {
  return i18n.use(initReactI18next).init({
    resources,
    defaultNS: "common",
    ns: [...I18N_NAMESPACES],
    fallbackNS: [...I18N_FALLBACK_NAMESPACES],
    lng: getSystemLanguage(),
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
    },
  });
}

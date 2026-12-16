export const en = {
  meta: {
    title: "Yishan — Save yourself for the decisions that matter",
    description: "A local-first coding agent that leaves the art of programming to you.",
    aboutTitle: "About — Yishan",
    privacyTitle: "Privacy — Yishan",
  },
  nav: {
    skip: "Skip to content",
    principles: "Principles",
    why: "Why Yishan",
    docs: "Docs",
    changelog: "Changelog",
    theme: "Switch between light and dark",
    language: "Language",
    home: "Yishan home",
  },
  download: {
    mac: "Download for macOS",
    linux: "Download for Linux",
    generic: "Download Yishan",
    more: "More downloads",
    allReleases: "All releases",
    options: {
      macArm: "macOS (Apple Silicon)",
      macIntel: "macOS (Intel)",
      linuxAppImage: "Linux (AppImage)",
      linuxDeb: "Linux (.deb)",
      linuxRpm: "Linux (.rpm)",
    },
  },
  hero: {
    title: "Save yourself for the decisions that matter",
    subtitle: "A local-first coding agent that leaves the art of programming to you",
    github: "View on GitHub",
    facts: ["Free and open source", "Works without an account"],
    screenshot: "Yishan workspace with the agent chat, files and terminals in one window",
  },
  manifesto: {
    title: "Why we're building Yishan",
    opening: "There are countless coding agents, and Yishan doesn't shine the brightest",
    paragraphs: [
      "We're not out to reinvent programming, or to make a hurried world go any faster.",
      "We want AI to take the tedium out of programming, not the joy of thinking. To lighten the work of making things, not to do the making for you.",
      "So that even on your busiest days, you still have a place to think, explore and make things.",
    ],
    signoff: "Enjoy building, at your own pace",
  },
  local: {
    eyebrow: "In plain sight",
    title: "Every step, right in front of you",
    body: "Yishan works on your own computer. Every line it changes stays in your git history, ready to compare, keep or throw away. Everything it remembers is a file you can open. What leaves this machine is up to you.",
    plate: "Every change, laid out in front of you",
  },
  careful: {
    eyebrow: "With care",
    title: "Before it acts, it asks",
    body: "A real repository deserves care. Each piece of work happens on its own branch, away from your main line, and a new tool runs only once you've said yes. It agrees on the goal before it starts, and asks before stepping outside it.",
    rulesLabel: "from the rules the Yishan agent keeps",
    // Quoted verbatim from apps/cli/internal/nativeagent/prompt/instructions.md.
    rules: [
      "Before editing a file that is not needed by the stated Goal, or before adding a new dependency, abstraction, or file, stop and ask. State the file, the reason, and the alternative. Do not do it first and report later.",
      "Continue routine implementation, tests, and debugging inside the agreed scope without asking. Ask before leaving the scope or taking a risky or hard-to-reverse action.",
    ],
  },
  memory: {
    eyebrow: "It remembers",
    title: "What you've told it, it keeps",
    body: "The decisions you've made, the conventions you've settled on, the lessons learned the hard way: it picks them up as you go and tidies them each day. Next time you sit down, there's no need to start from the beginning.",
    plate: "Each memory is a page you can read and change",
  },
  away: {
    eyebrow: "Away from the desk",
    title: "Go take a walk",
    body: "So much of the work no longer needs you watching over it. Hand it over, and go see the people and places you've been meaning to. If it isn't sure, it will catch up with you to ask. Some things it has already started before you say a word.",
    plate: "Out on a walk, still in the loop",
  },
  cta: {
    title: "Spend your time on the calls only you can make",
  },
  footer: {
    tagline: "A local-first coding agent.",
    slogan: "Enjoy building, at your own pace",
    product: "Product",
    company: "Company",
    about: "About",
    privacy: "Privacy",
    contact: "Contact",
    copyright: "© 2026 Yishan. Open source under the MIT license.",
  },
};

export type Dictionary = typeof en;

import type { Locale } from "@/i18n";
import type { DocPage } from "./document";

const GITHUB_URL = "https://github.com/yishan-io/yishan-mono";

// TODO: add who builds Yishan and the story behind the name once written.
export const aboutPage: Record<Locale, DocPage> = {
  en: {
    title: "About Yishan",
    blocks: [
      {
        type: "p",
        text: "Yishan is a local-first coding agent for professional engineers. It does the work; the decisions stay with you.",
      },
      {
        type: "p",
        text: "We think the job of a software engineer is changing. Less of it is writing every line, and more of it is owning a part of the product: setting direction, making trade-offs, standing behind the result. Tools should take the busywork and leave the judgment to people.",
      },
      { type: "h2", text: "What we believe" },
      {
        type: "list",
        items: [
          {
            lead: "Nothing happens out of sight.",
            text: "Yishan runs on your machine, in your real repo. What it changes and what it remembers, you can see.",
          },
          {
            lead: "Your repo is real. Your agent should act like it.",
            text: "Work happens in isolated worktrees, under rules you can read.",
          },
          {
            lead: "Never explain the same thing twice.",
            text: "What you decide is remembered, in files you own.",
          },
          { lead: "Built for engineering, nothing else.", text: "No ceremony, no everything-assistant." },
        ],
      },
      { type: "h2", text: "Open source" },
      {
        type: "p",
        text: "Yishan is open source under the MIT license. Code, issues and releases are on",
        link: { label: "GitHub", href: GITHUB_URL },
      },
      { type: "h2", text: "Contact" },
      { type: "p", text: "Write to us at", link: { label: "support@yishan.io", href: "mailto:support@yishan.io" } },
    ],
  },
  zh: {
    title: "关于移山",
    blocks: [
      { type: "p", text: "移山是为专业工程师打造的本地优先 coding agent。活它来干，决定留给你。" },
      {
        type: "p",
        text: "我们认为软件工程师的工作正在变化：逐行写代码的部分越来越少，对一块产品负责的部分越来越多，要定方向、做取舍、对结果负责。工具应该接过杂活，把判断留给人。",
      },
      { type: "h2", text: "我们的理念" },
      {
        type: "list",
        items: [
          {
            lead: "没有看不见的地方。",
            text: "移山在你的机器上、你真实的仓库里运行，它改了什么、记了什么，你都看得到。",
          },
          {
            lead: "你的仓库是真的，agent 也该当真对待。",
            text: "工作在独立的 worktree 里进行，遵守你看得到的规则。",
          },
          { lead: "同样的事，不用说第二遍。", text: "你的决定会被记住，存在你自己的文件里。" },
          { lead: "只为工程而做。", text: "不走繁琐流程，不做什么都管的助手。" },
        ],
      },
      { type: "h2", text: "开源" },
      {
        type: "p",
        text: "移山以 MIT 协议开源，代码、issue 和版本发布都在",
        link: { label: "GitHub", href: GITHUB_URL },
      },
      { type: "h2", text: "联系我们" },
      { type: "p", text: "来信请寄", link: { label: "support@yishan.io", href: "mailto:support@yishan.io" } },
    ],
  },
};

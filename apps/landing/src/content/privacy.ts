import type { Locale } from "@/i18n";
import type { DocPage } from "./document";

// Facts checked against the code on 2026-12-07; sources are listed in
// .my-context/marketing/about-privacy-draft.md. Update both when a data flow changes.
export const privacyPage: Record<Locale, DocPage> = {
  en: {
    title: "Privacy",
    updated: "Last updated: December 7, 2026",
    blocks: [
      { type: "p", text: "Yishan is local-first. Most of what you do in Yishan never reaches us." },
      { type: "h2", text: "What stays on your machine" },
      {
        type: "p",
        text: "Your projects, workspaces, code, terminals, agent conversations, tasks, memory and usage statistics are stored on your computer, under your Yishan home folder. We don't collect them. The desktop app and CLI don't send usage data or telemetry to us, and they don't include third-party analytics or crash reporting. If we add telemetry later, we will update this page before it ships.",
      },
      { type: "h2", text: "What goes to your model provider" },
      {
        type: "p",
        text: "When you use the Yishan agent or Claude Code, your prompts and the code context the agent reads are sent to the model provider you choose, using your own credentials. Their privacy policy applies to that data.",
      },
      {
        type: "p",
        text: "API keys and sign-ins you add for model providers are stored encrypted on your machine. On macOS the encryption key is kept in the system keychain; on Linux it is a file in your Yishan home that only you can read.",
      },
      { type: "h2", text: "When you sign in (optional)" },
      {
        type: "p",
        text: "You can use Yishan without an account. If you sign in with your Google account, our service at api.yishan.io stores your name, email address and the organizations you belong to, so that account features work.",
      },
      { type: "h2", text: "On your phone (signed-in users only)" },
      {
        type: "p",
        text: "The phone reaches your computer through our relay at relay.yishan.io, and so do webhooks for automations, such as GitHub events. The relay passes messages along over an encrypted connection and does not keep them. It stores only which computers you have connected and when each was last online.",
      },
      { type: "h2", text: "Updates and downloads" },
      {
        type: "p",
        text: "The app checks GitHub for new releases. If you turn on computer use, Yishan downloads the open-computer-use tool from GitHub.",
      },
      { type: "h2", text: "Other requests the app makes" },
      {
        type: "list",
        items: [
          { text: "Git fetches from and pushes to your own remotes." },
          { text: "To estimate token costs, it downloads a public model price list from GitHub once a day." },
          {
            text: "To draw Mermaid diagrams in Markdown previews, it loads the Mermaid library from the jsDelivr CDN.",
          },
          { text: "Pages you open in the built-in browser load from their own sites." },
        ],
      },
      { type: "h2", text: "This website" },
      {
        type: "p",
        text: "yishan.io uses Google Analytics to count visits. The download button asks the GitHub API for the latest release.",
      },
      { type: "h2", text: "Contact" },
      { type: "p", text: "Questions:", link: { label: "support@yishan.io", href: "mailto:support@yishan.io" } },
    ],
  },
  zh: {
    title: "隐私说明",
    updated: "最后更新：2026 年 12 月 7 日",
    blocks: [
      { type: "p", text: "移山是本地优先的。你在移山里做的大部分事情，我们都接触不到。" },
      { type: "h2", text: "留在你机器上的数据" },
      {
        type: "p",
        text: "你的项目、workspace、代码、终端、agent 对话、任务、记忆和用量统计，都存在你电脑上的移山主目录里。我们不收集这些数据。桌面应用和 CLI 不会向我们上传用量或遥测数据，也没有接入任何第三方统计或崩溃上报。如果以后加入遥测，我们会在上线前更新本页。",
      },
      { type: "h2", text: "发给模型服务商的数据" },
      {
        type: "p",
        text: "使用移山 agent 或 Claude Code 时，你的请求和 agent 读取的代码内容，会用你自己的凭据发送给你选择的模型服务商。这部分数据适用对方的隐私政策。",
      },
      {
        type: "p",
        text: "你为模型服务商添加的 API key 和登录凭据，都加密保存在你的机器上。macOS 上，加密密钥存放在系统钥匙串里。Linux 上，它是移山主目录里一个只有你能读的文件。",
      },
      { type: "h2", text: "登录时（可选）" },
      {
        type: "p",
        text: "不登录也能使用移山。如果你用 Google 账号登录，我们在 api.yishan.io 的服务会保存你的名字、邮箱和你所属的组织，用来支持账号相关的功能。",
      },
      { type: "h2", text: "用手机时（仅限登录用户）" },
      {
        type: "p",
        text: "手机通过我们在 relay.yishan.io 的中转服务连到你的电脑，自动化用到的 webhook（比如 GitHub 事件）也经由它送达。中转服务通过加密连接传递消息，只转发，不保存。它只记录你连接了哪几台电脑，以及每台最后在线的时间。",
      },
      { type: "h2", text: "更新和下载" },
      {
        type: "p",
        text: "应用会到 GitHub 检查新版本。如果你打开 computer use，移山会从 GitHub 下载 open-computer-use 工具。",
      },
      { type: "h2", text: "应用发出的其他请求" },
      {
        type: "list",
        items: [
          { text: "git 会从你自己的远程仓库拉取和推送代码。" },
          { text: "为了估算 token 费用，应用每天从 GitHub 下载一次公开的模型价格表。" },
          { text: "在 Markdown 预览里绘制 Mermaid 图时，会从 jsDelivr CDN 加载 Mermaid 库。" },
          { text: "你在内置浏览器里打开的网页，会从各自的网站加载。" },
        ],
      },
      { type: "h2", text: "本网站" },
      { type: "p", text: "yishan.io 使用 Google Analytics 统计访问量。下载按钮会请求 GitHub API 获取最新版本信息。" },
      { type: "h2", text: "联系我们" },
      { type: "p", text: "有问题请联系", link: { label: "support@yishan.io", href: "mailto:support@yishan.io" } },
    ],
  },
};

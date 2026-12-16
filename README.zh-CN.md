<p align="center">
  <img src="apps/desktop/src/assets/images/yishan-transparent.png" alt="Yishan logo" width="129" height="100" />
</p>

<h1 align="center">移山</h1>

<p align="center">
  <a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License" /></a>
  <a href="https://github.com/yishan-io/yishan-mono/actions/workflows/pr-unit-tests.yml"><img src="https://github.com/yishan-io/yishan-mono/actions/workflows/pr-unit-tests.yml/badge.svg" alt="PR Unit Tests" /></a>
   <a href="https://github.com/yishan-io/yishan-mono/actions/workflows/release.yml"><img src="https://github.com/yishan-io/yishan-mono/actions/workflows/release.yml/badge.svg" alt="Release" /></a>
  <a href="https://github.com/yishan-io/yishan-mono/stargazers"><img src="https://img.shields.io/github/stars/yishan-io/yishan-mono?style=social" alt="GitHub stars" /></a>
</p>

**把精力留给真正重要的决定**

移山是为专业工程师打造的本地优先 coding agent。活它来干，决定留给你。

<!-- TODO: 补一张 0.28 的 workspace 截图（agent 对话、文件和终端）。 -->

## 我们的理念

- **没有看不见的地方。** 移山在你的机器上、你真实的仓库里运行。改了什么在 git 里，记了什么在普通文件里，请求只发给你选择的模型服务商。不用云端沙盒，也不用注册账号。
- **你的仓库是真的，agent 也该当真对待。** 每个 workspace 都是独立的 git worktree，碰不到主分支。项目里的 MCP server 要你批准才会运行。agent 遵守成文的规则：先对齐目标和范围，越界前先问。
- **同样的事，不用说第二遍。** 决定和经验以普通 Markdown 文件的形式记下来，每个新会话一开始就已经知道。
- **只为工程而做。** 一个 workspace 里就有对话、文件和终端。不用配置，不走繁琐流程。

## 其他

- 自带移山 agent，也能直接跑 Claude Code
- 用定时任务处理例行工作
- 读取项目 `.mcp.json` 里的 MCP server，经你批准后使用
- 一键在 VS Code、Cursor、JetBrains、Xcode 等编辑器里打开 workspace

## 快速开始

在 [yishan.io](https://yishan.io) 或 [版本发布页](https://github.com/yishan-io/yishan-mono/releases/latest) 下载 macOS 或 Linux 版。

如需从源码构建和参与贡献，请查看 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 链接

- [官网](https://yishan.io)
- [更新日志](https://github.com/yishan-io/yishan-mono/releases)
- [贡献指南](CONTRIBUTING.md)
- [许可证](LICENSE)

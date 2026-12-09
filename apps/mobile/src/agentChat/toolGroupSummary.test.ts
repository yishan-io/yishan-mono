import { describe, expect, it } from "vitest";

import { formatToolGroupSummary } from "@/agentChat/toolGroupSummary";
import { i18n } from "@/i18n/i18n";

const t = i18n.getFixedT("en");
const zh = i18n.getFixedT("zh");

describe("formatToolGroupSummary", () => {
  it("counts each kind of call, one and many", () => {
    expect(
      formatToolGroupSummary(
        [
          { key: "read", count: 2 },
          { key: "bash", count: 1 },
          { key: "used", count: 3, toolName: "github" },
        ],
        t,
      ),
    ).toBe("2 files read · 1 command ran · 3 github calls");
  });

  it("says nothing for no calls and names an unknown tool", () => {
    expect(formatToolGroupSummary([], t)).toBe("");
    expect(formatToolGroupSummary([{ key: "used", count: 1 }], t)).toBe("1 tool call");
  });

  it("uses the desktop's Chinese wording", () => {
    expect(
      formatToolGroupSummary(
        [
          { key: "read", count: 2 },
          { key: "used", count: 3, toolName: "github" },
        ],
        zh,
      ),
    ).toBe("读取 2 个文件 · 调用 github 3 次");
  });
});

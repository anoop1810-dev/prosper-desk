import { expect, test } from "vitest";
import { mask, redact } from "@/lib/env";
test("keys are masked and redacted from logs", () => {
  expect(mask("sk-ant-abcdef1234")).toBe("•••• 1234");
  const out = redact("key sk-ant-api03-ABCDEFGHIJKL and xai-ZZZZZZZZZZZZ and Bearer abc.def.ghi");
  expect(out).not.toMatch(/ABCDEFGHIJKL|ZZZZZZZZZZZZ|abc\.def/);
});

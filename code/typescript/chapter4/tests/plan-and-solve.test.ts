import test from "node:test";
import assert from "node:assert/strict";
import { Planner, PlanAndSolveAgent } from "../src/plan-and-solve.ts";
import type { ChatMessage, LLMClient } from "../src/llm-client.ts";

class ScriptedLLM implements LLMClient {
  private index = 0;

  constructor(private readonly responses: string[]) {}

  async think(_messages: ChatMessage[]): Promise<string> {
    return this.responses[this.index++] ?? "";
  }
}

test("Planner extracts a string list from fenced model output", async () => {
  const planner = new Planner(new ScriptedLLM(['```python\n["拆解问题", "计算答案"]\n```']));

  assert.deepEqual(await planner.plan("题目"), ["拆解问题", "计算答案"]);
});

test("Planner returns an empty plan for malformed output", async () => {
  const planner = new Planner(new ScriptedLLM(["不是列表"]));

  assert.deepEqual(await planner.plan("题目"), []);
});

test("PlanAndSolveAgent returns the final executor step answer", async () => {
  const llm = new ScriptedLLM([
    '```python\n["第一步", "第二步"]\n```',
    "第一步结果",
    "最终结果",
  ]);
  const agent = new PlanAndSolveAgent(llm, { logger: () => undefined });

  assert.equal(await agent.run("题目"), "最终结果");
});

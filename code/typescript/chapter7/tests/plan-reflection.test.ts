import test from "node:test";
import assert from "node:assert/strict";
import { MyPlanAndSolveAgent } from "../src/my-plan-solve-agent.ts";
import { MyReflectionAgent } from "../src/my-reflection-agent.ts";
import type { ChatMessage, LLMClient } from "../src/llm.ts";

class ScriptedLLM implements LLMClient {
  private index = 0;

  constructor(private readonly responses: string[]) {}

  async invoke(_messages: ChatMessage[]): Promise<string> {
    return this.responses[this.index++] ?? "";
  }

  async *streamInvoke(_messages: ChatMessage[]): AsyncIterable<string> {}
}

test("MyPlanAndSolveAgent plans and returns final step result", async () => {
  const llm = new ScriptedLLM(['["第一步", "第二步"]', "中间结果", "最终结果"]);
  const agent = new MyPlanAndSolveAgent("规划助手", llm);

  assert.equal(await agent.run("复杂问题"), "最终结果");
  assert.equal(agent.getHistory().length, 2);
});

test("MyReflectionAgent refines an answer using feedback", async () => {
  const llm = new ScriptedLLM(["初稿", "需要更具体", "终稿"]);
  const agent = new MyReflectionAgent("反思助手", llm, undefined, 1);

  assert.equal(await agent.run("写短文"), "终稿");
  assert.equal(agent.getHistory().length, 2);
});

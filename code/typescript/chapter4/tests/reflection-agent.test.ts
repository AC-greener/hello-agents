import test from "node:test";
import assert from "node:assert/strict";
import { Memory, ReflectionAgent } from "../src/reflection-agent.ts";
import type { ChatMessage, LLMClient } from "../src/llm-client.ts";

class ScriptedLLM implements LLMClient {
  private index = 0;

  constructor(private readonly responses: string[]) {}

  async think(_messages: ChatMessage[]): Promise<string> {
    return this.responses[this.index++] ?? "";
  }
}

test("Memory formats execution and reflection records as a trajectory", () => {
  const memory = new Memory();

  memory.addRecord("execution", "code v1");
  memory.addRecord("reflection", "请优化");

  assert.equal(
    memory.getTrajectory(),
    "--- 上一轮尝试 (代码) ---\ncode v1\n\n--- 评审员反馈 ---\n请优化",
  );
  assert.equal(memory.getLastExecution(), "code v1");
});

test("ReflectionAgent stops when reviewer says no improvement is needed", async () => {
  const llm = new ScriptedLLM(["code v1", "无需改进"]);
  const agent = new ReflectionAgent(llm, { maxIterations: 3, logger: () => undefined });

  assert.equal(await agent.run("写函数"), "code v1");
});

test("ReflectionAgent refines code when feedback asks for improvement", async () => {
  const llm = new ScriptedLLM(["code v1", "使用筛法优化", "code v2", "无需改进"]);
  const agent = new ReflectionAgent(llm, { maxIterations: 2, logger: () => undefined });

  assert.equal(await agent.run("写函数"), "code v2");
});

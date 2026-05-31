import test from "node:test";
import assert from "node:assert/strict";
import { MyReActAgent } from "../src/my-react-agent.ts";
import { ToolRegistry } from "../src/tools.ts";
import type { ChatMessage, LLMClient } from "../src/llm.ts";

class ScriptedLLM implements LLMClient {
  private index = 0;

  constructor(private readonly responses: string[]) {}

  async invoke(_messages: ChatMessage[]): Promise<string> {
    return this.responses[this.index++] ?? "";
  }

  async *streamInvoke(_messages: ChatMessage[]): AsyncIterable<string> {}
}

test("MyReActAgent executes actions until Finish", async () => {
  const llm = new ScriptedLLM([
    "Thought: 需要计算\nAction: calculate[2 + 3]",
    "Thought: 已有答案\nAction: Finish[答案是5]",
  ]);
  const registry = new ToolRegistry();
  registry.registerFunction("calculate", "计算", (input) => `calc:${input}`);
  const agent = new MyReActAgent("推理助手", llm, registry, undefined, undefined, 3);

  assert.equal(await agent.run("2+3?"), "答案是5");
  assert.deepEqual(agent.currentHistory, ["Action: calculate[2 + 3]", "Observation: calc:2 + 3"]);
});

test("MyReActAgent returns fallback when max steps are reached", async () => {
  const llm = new ScriptedLLM(["Thought: 继续\nAction: calculate[1 + 1]"]);
  const registry = new ToolRegistry();
  registry.registerFunction("calculate", "计算", () => "2");
  const agent = new MyReActAgent("推理助手", llm, registry, undefined, undefined, 1);

  assert.equal(await agent.run("问题"), "抱歉，我无法在限定步数内完成这个任务。");
});

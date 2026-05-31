import test from "node:test";
import assert from "node:assert/strict";
import { MySimpleAgent } from "../src/my-simple-agent.ts";
import { ToolRegistry } from "../src/tools.ts";
import type { ChatMessage, LLMClient } from "../src/llm.ts";

class ScriptedLLM implements LLMClient {
  private index = 0;
  readonly calls: ChatMessage[][] = [];

  constructor(private readonly responses: string[]) {}

  async invoke(messages: ChatMessage[]): Promise<string> {
    this.calls.push(messages);
    return this.responses[this.index++] ?? "";
  }

  async *streamInvoke(_messages: ChatMessage[]): AsyncIterable<string> {
    yield "A";
    yield "B";
  }
}

test("MySimpleAgent runs a basic conversation and records history", async () => {
  const llm = new ScriptedLLM(["你好"]);
  const agent = new MySimpleAgent("基础助手", llm, "你是一个友好的AI助手。", undefined, undefined, false);

  assert.equal(await agent.run("介绍一下自己"), "你好");
  assert.equal(agent.getHistory().length, 2);
  assert.equal(llm.calls[0][0].role, "system");
});

test("MySimpleAgent executes tool calls and asks for final answer", async () => {
  const llm = new ScriptedLLM(["我需要计算 [TOOL_CALL:calculator:2 + 3]", "结果是5"]);
  const registry = new ToolRegistry();
  registry.registerFunction("calculator", "计算器", (input) => `calc:${input}`);
  const agent = new MySimpleAgent("增强助手", llm, "你是助手", undefined, registry, true);

  assert.equal(await agent.run("算一下", 2), "结果是5");
  assert.match(llm.calls[1][3].content, /工具执行结果/);
  assert.match(llm.calls[1][3].content, /calc:2 \+ 3/);
});

test("MySimpleAgent parses tool parameters", () => {
  const agent = new MySimpleAgent("助手", new ScriptedLLM([]));

  assert.deepEqual(agent.parseToolParameters("search", "Python"), { query: "Python" });
  assert.deepEqual(agent.parseToolParameters("memory", "用户信息"), {
    action: "search",
    query: "用户信息",
  });
  assert.deepEqual(agent.parseToolParameters("x", "a=1,b=2"), { a: "1", b: "2" });
});

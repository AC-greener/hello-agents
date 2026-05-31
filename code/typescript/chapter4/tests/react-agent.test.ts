import test from "node:test";
import assert from "node:assert/strict";
import { ReActAgent } from "../src/react-agent.ts";
import { ToolExecutor } from "../src/tools.ts";
import type { ChatMessage, LLMClient } from "../src/llm-client.ts";

class ScriptedLLM implements LLMClient {
  private index = 0;

  constructor(private readonly responses: string[]) {}

  async think(_messages: ChatMessage[]): Promise<string> {
    return this.responses[this.index++] ?? "";
  }
}

test("ReActAgent calls a tool and then returns a Finish answer", async () => {
  const executor = new ToolExecutor();
  executor.registerTool("Search", "搜索工具", async (query) => `result for ${query}`);
  const llm = new ScriptedLLM([
    "Thought: 需要搜索。\nAction: Search[华为最新手机]",
    "Thought: 信息足够。\nAction: Finish[最终答案]",
  ]);

  const agent = new ReActAgent(llm, executor, { maxSteps: 3, logger: () => undefined });
  const answer = await agent.run("问题");

  assert.equal(answer, "最终答案");
  assert.deepEqual(agent.history, [
    "Action: Search[华为最新手机]",
    "Observation: result for 华为最新手机",
  ]);
});

test("ReActAgent parses multiline thoughts and bracketed action input", () => {
  const agent = new ReActAgent(new ScriptedLLM([]), new ToolExecutor());

  assert.deepEqual(agent.parseOutput("Thought: 第一行\n第二行\nAction: Finish[答案]"), {
    thought: "第一行\n第二行",
    action: "Finish[答案]",
  });
  assert.deepEqual(agent.parseAction("Search[天气[上海]]"), {
    toolName: "Search",
    toolInput: "天气[上海]",
  });
  assert.equal(agent.parseActionInput("Finish[完成]"), "完成");
});

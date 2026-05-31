import test from "node:test";
import assert from "node:assert/strict";
import { Agent, Config, Message } from "../src/core.ts";
import type { ChatMessage, LLMClient } from "../src/llm.ts";

class EchoLLM implements LLMClient {
  async invoke(messages: ChatMessage[]): Promise<string> {
    return messages.at(-1)?.content ?? "";
  }

  async *streamInvoke(messages: ChatMessage[]): AsyncIterable<string> {
    yield await this.invoke(messages);
  }
}

class TestAgent extends Agent {
  async run(inputText: string): Promise<string> {
    this.addMessage(new Message(inputText, "user"));
    return inputText;
  }
}

test("Message stores content, role, and timestamp", () => {
  const message = new Message("hello", "user");

  assert.equal(message.content, "hello");
  assert.equal(message.role, "user");
  assert.ok(message.timestamp instanceof Date);
});

test("Config applies defaults and overrides", () => {
  const config = new Config({ temperature: 0.2, maxTokens: 100 });

  assert.equal(config.temperature, 0.2);
  assert.equal(config.maxTokens, 100);
  assert.equal(config.timeout, 60);
});

test("Agent stores and clears history", async () => {
  const agent = new TestAgent("tester", new EchoLLM());

  await agent.run("hi");
  assert.equal(agent.getHistory().length, 1);
  agent.clearHistory();
  assert.deepEqual(agent.getHistory(), []);
});

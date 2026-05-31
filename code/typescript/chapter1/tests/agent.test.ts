import test from "node:test";
import assert from "node:assert/strict";
import {
  AgentRunner,
  parseAction,
  parseToolCall,
  resolveLLMConfig,
  truncateToFirstThoughtAction,
  type LLMClient,
  type ToolMap,
} from "../src/first-agent-test.ts";

class ScriptedLLM implements LLMClient {
  private index = 0;

  constructor(private readonly responses: string[]) {}

  async generate(_prompt: string, _systemPrompt: string): Promise<string> {
    return this.responses[this.index++] ?? "";
  }
}

test("truncateToFirstThoughtAction keeps only the first Thought/Action pair", () => {
  const output = [
    "Thought: 先查天气",
    "Action: get_weather(city=\"北京\")",
    "Observation: 多余内容",
    "Thought: 第二轮不应保留",
    "Action: Finish[错]",
  ].join("\n");

  assert.equal(
    truncateToFirstThoughtAction(output),
    "Thought: 先查天气\nAction: get_weather(city=\"北京\")",
  );
});

test("parseAction recognizes Finish and tool actions", () => {
  assert.deepEqual(parseAction("Action: Finish[北京适合去故宫]"), {
    kind: "finish",
    answer: "北京适合去故宫",
  });

  assert.deepEqual(parseAction('Action: get_attraction(city="北京", weather="晴")'), {
    kind: "tool",
    toolName: "get_attraction",
    args: { city: "北京", weather: "晴" },
  });
});

test("parseToolCall returns null for invalid tool syntax", () => {
  assert.equal(parseToolCall("not a call"), null);
});

test("resolveLLMConfig accepts OpenAI-style environment variable names", () => {
  assert.deepEqual(
    resolveLLMConfig({
      OPENAI_API_KEY: "key",
      OPENAI_BASE_URL: "https://example.test/v1",
      MODEL_NAME: "demo-model",
    }),
    {
      apiKey: "key",
      baseUrl: "https://example.test/v1",
      model: "demo-model",
    },
  );
});

test("AgentRunner executes tools until the model finishes", async () => {
  const llm = new ScriptedLLM([
    'Thought: 查询天气\nAction: get_weather(city="北京")',
    'Thought: 推荐景点\nAction: get_attraction(city="北京", weather="北京当前天气：晴，气温20摄氏度")',
    "Thought: 信息足够\nAction: Finish[今天北京天气晴，适合去颐和园。]",
  ]);

  const tools: ToolMap = {
    get_weather: async ({ city }) => `${city}当前天气：晴，气温20摄氏度`,
    get_attraction: async ({ city, weather }) => `${city}在${weather}时适合去颐和园`,
  };

  const runner = new AgentRunner(llm, tools, { maxIterations: 5 });
  const result = await runner.run("查询北京天气并推荐景点");

  assert.equal(result.finalAnswer, "今天北京天气晴，适合去颐和园。");
  assert.deepEqual(result.promptHistory, [
    "用户请求: 查询北京天气并推荐景点",
    'Thought: 查询天气\nAction: get_weather(city="北京")',
    "Observation: 北京当前天气：晴，气温20摄氏度",
    'Thought: 推荐景点\nAction: get_attraction(city="北京", weather="北京当前天气：晴，气温20摄氏度")',
    "Observation: 北京在北京当前天气：晴，气温20摄氏度时适合去颐和园",
    "Thought: 信息足够\nAction: Finish[今天北京天气晴，适合去颐和园。]",
  ]);
});

test("AgentRunner emits detailed run logs", async () => {
  const logs: string[] = [];
  const llm = new ScriptedLLM(['Thought: 查询天气\nAction: get_weather(city="北京")']);
  const tools: ToolMap = {
    get_weather: async ({ city }) => `${city}当前天气：晴`,
  };

  const runner = new AgentRunner(llm, tools, {
    maxIterations: 1,
    logger: (message) => logs.push(message),
  });

  await runner.run("查询天气");

  assert.ok(logs.some((line) => line.includes("Prompt历史条数: 1")));
  assert.ok(logs.some((line) => line.includes("Prompt字符数:")));
  assert.ok(logs.some((line) => line.includes("FullPrompt开始")));
  assert.ok(logs.some((line) => line.includes("用户请求: 查询天气")));
  assert.ok(logs.some((line) => line.includes("FullPrompt结束")));
  assert.ok(logs.some((line) => line.includes("解析Action: 调用工具 get_weather")));
  assert.ok(logs.some((line) => line.includes('工具参数: {"city":"北京"}')));
  assert.ok(logs.some((line) => line.includes("工具结果字符数: 8")));
});

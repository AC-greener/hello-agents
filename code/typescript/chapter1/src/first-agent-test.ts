import "dotenv/config";
import OpenAI from "openai";

export const AGENT_SYSTEM_PROMPT = `
你是一个智能旅行助手。你的任务是分析用户的请求，并使用可用工具一步步地解决问题。

# 可用工具:
- \`get_weather(city: str)\`: 查询指定城市的实时天气。
- \`get_attraction(city: str, weather: str)\`: 根据城市和天气搜索推荐的旅游景点。

# 输出格式要求:
你的每次回复必须严格遵循以下格式，包含一对Thought和Action：

Thought: [你的思考过程和下一步计划]
Action: [你要执行的具体行动]

Action的格式必须是以下之一：
1. 调用工具：function_name(arg_name="arg_value")
2. 结束任务：Finish[最终答案]

# 重要提示:
- 每次只输出一对Thought-Action
- Action必须在同一行，不要换行
- 当收集到足够信息可以回答用户问题时，必须使用 Action: Finish[最终答案] 格式结束

请开始吧！
`;

export type ToolArgs = Record<string, string>;
export type ToolFunction = (args: ToolArgs) => Promise<string> | string;
export type ToolMap = Record<string, ToolFunction>;

export interface LLMClient {
  generate(prompt: string, systemPrompt: string): Promise<string>;
}

export type ParsedAction =
  | { kind: "finish"; answer: string }
  | { kind: "tool"; toolName: string; args: ToolArgs }
  | { kind: "invalid"; error: string };

export interface AgentRunResult {
  finalAnswer: string | null;
  promptHistory: string[];
  iterations: number;
}

export type AgentLogger = (message: string) => void;

export interface AgentRunnerOptions {
  maxIterations?: number;
  systemPrompt?: string;
  logger?: AgentLogger;
}

export interface LLMConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

export function resolveLLMConfig(env: NodeJS.ProcessEnv = process.env): LLMConfig {
  return {
    apiKey: env.LLM_API_KEY ?? env.OPENAI_API_KEY,
    baseUrl: env.LLM_BASE_URL ?? env.OPENAI_BASE_URL,
    model: env.LLM_MODEL_ID ?? env.MODEL_NAME ?? env.OPENAI_MODEL,
  };
}

export class OpenAICompatibleClient implements LLMClient {
  private readonly client: OpenAI;

  constructor(
    private readonly model: string,
    apiKey: string,
    baseURL: string,
  ) {
    this.client = new OpenAI({ apiKey, baseURL });
  }

  async generate(prompt: string, systemPrompt: string): Promise<string> {
    console.log("正在调用大语言模型...");
    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: prompt },
        ],
        stream: false,
      });
      console.log("大语言模型响应成功。");
      return response.choices[0]?.message?.content ?? "";
    } catch (error) {
      console.log(`调用LLM API时发生错误: ${String(error)}`);
      return "错误：调用语言模型服务时出错。";
    }
  }
}

export async function getWeather(args: ToolArgs): Promise<string> {
  const city = args.city;
  if (!city) {
    return "错误：缺少 city 参数。";
  }

  const url = `https://wttr.in/${encodeURIComponent(city)}?format=j1`;

  try {
    const response = await fetch(url);
    if (!response.ok) {
      return `错误：查询天气时遇到网络问题 - HTTP ${response.status}`;
    }

    const data = (await response.json()) as {
      current_condition?: Array<{
        weatherDesc?: Array<{ value?: string }>;
        temp_C?: string;
      }>;
    };
    const currentCondition = data.current_condition?.[0];
    const weatherDesc = currentCondition?.weatherDesc?.[0]?.value;
    const tempC = currentCondition?.temp_C;

    if (!weatherDesc || !tempC) {
      return "错误：解析天气数据失败，可能是城市名称无效。";
    }

    return `${city}当前天气：${weatherDesc}，气温${tempC}摄氏度`;
  } catch (error) {
    return `错误：查询天气时遇到网络问题 - ${String(error)}`;
  }
}

export async function getAttraction(args: ToolArgs): Promise<string> {
  const city = args.city;
  const weather = args.weather;
  const apiKey = process.env.TAVILY_API_KEY;

  if (!city || !weather) {
    return "错误：缺少 city 或 weather 参数。";
  }
  if (!apiKey) {
    return "错误：未配置TAVILY_API_KEY。";
  }

  const query = `'${city}' 在'${weather}'天气下最值得去的旅游景点推荐及理由`;

  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        include_answer: true,
      }),
    });

    if (!response.ok) {
      return `错误：执行Tavily搜索时出现问题 - HTTP ${response.status}`;
    }

    const data = (await response.json()) as {
      answer?: string;
      results?: Array<{ title?: string; content?: string }>;
    };

    if (data.answer) {
      return data.answer;
    }

    const formattedResults =
      data.results
        ?.map((result) => `- ${result.title ?? ""}: ${result.content ?? ""}`)
        .filter((line) => line.trim() !== "- :") ?? [];

    if (formattedResults.length === 0) {
      return "抱歉，没有找到相关的旅游景点推荐。";
    }

    return `根据搜索，为您找到以下信息：\n${formattedResults.join("\n")}`;
  } catch (error) {
    return `错误：执行Tavily搜索时出现问题 - ${String(error)}`;
  }
}

export const availableTools: ToolMap = {
  get_weather: getWeather,
  get_attraction: getAttraction,
};

export function truncateToFirstThoughtAction(output: string): string {
  const match = output.match(
    /(Thought:.*?Action:.*?)(?=\n\s*(?:Thought:|Action:|Observation:)|\Z)/s,
  );
  return match ? match[1].trim() : output;
}

export function parseToolCall(action: string): { toolName: string; args: ToolArgs } | null {
  const callMatch = action.match(/^(\w+)\((.*)\)$/s);
  if (!callMatch) {
    return null;
  }

  const [, toolName, argsText] = callMatch;
  const args: ToolArgs = {};
  for (const match of argsText.matchAll(/(\w+)="([^"]*)"/g)) {
    args[match[1]] = match[2];
  }

  return { toolName, args };
}

export function parseAction(llmOutput: string): ParsedAction {
  const actionMatch = llmOutput.match(/Action: (.*)/s);
  if (!actionMatch) {
    return {
      kind: "invalid",
      error: "错误: 未能解析到 Action 字段。请确保你的回复严格遵循 'Thought: ... Action: ...' 的格式。",
    };
  }

  const action = actionMatch[1].trim();
  if (action.startsWith("Finish")) {
    const finishMatch = action.match(/^Finish\[(.*)\]$/s);
    return {
      kind: "finish",
      answer: finishMatch?.[1] ?? "",
    };
  }

  const toolCall = parseToolCall(action);
  if (!toolCall) {
    return { kind: "invalid", error: `错误：无效的 Action 格式 '${action}'` };
  }

  return { kind: "tool", ...toolCall };
}

export class AgentRunner {
  constructor(
    private readonly llm: LLMClient,
    private readonly tools: ToolMap,
    private readonly options: AgentRunnerOptions = {},
  ) {}

  private log(message: string): void {
    (this.options.logger ?? console.log)(message);
  }

  async run(userPrompt: string): Promise<AgentRunResult> {
    const promptHistory = [`用户请求: ${userPrompt}`];
    const maxIterations = this.options.maxIterations ?? 5;
    const systemPrompt = this.options.systemPrompt ?? AGENT_SYSTEM_PROMPT;

    this.log(`Agent开始运行，最大循环次数: ${maxIterations}`);
    this.log(`用户请求: ${userPrompt}`);

    for (let index = 0; index < maxIterations; index += 1) {
      this.log(`--- 循环 ${index + 1}/${maxIterations} ---`);
      const fullPrompt = promptHistory.join("\n");
      this.log(`Prompt历史条数: ${promptHistory.length}`);
      this.log(`Prompt字符数: ${fullPrompt.length}`);
      this.log(`系统提示词字符数: ${systemPrompt.length}`);
      this.log("FullPrompt开始");
      this.log(fullPrompt);
      this.log("FullPrompt结束");

      let llmOutput = await this.llm.generate(fullPrompt, systemPrompt);
      this.log(`LLM原始输出字符数: ${llmOutput.length}`);
      const truncated = truncateToFirstThoughtAction(llmOutput);
      if (truncated !== llmOutput.trim()) {
        llmOutput = truncated;
        this.log("已截断多余的 Thought-Action 对");
      } else {
        this.log("LLM输出无需截断");
      }

      this.log(`模型输出:\n${llmOutput}`);
      promptHistory.push(llmOutput);
      this.log(`已写入模型输出，Prompt历史条数: ${promptHistory.length}`);

      const parsedAction = parseAction(llmOutput);
      if (parsedAction.kind === "finish") {
        this.log("解析Action: Finish");
        this.log(`最终答案字符数: ${parsedAction.answer.length}`);
        this.log(`任务完成，最终答案: ${parsedAction.answer}`);
        return {
          finalAnswer: parsedAction.answer,
          promptHistory,
          iterations: index + 1,
        };
      }

      if (parsedAction.kind === "invalid") {
        this.log("解析Action: 无效");
        const observation = `Observation: ${parsedAction.error}`;
        this.log(observation);
        this.log("=".repeat(40));
        promptHistory.push(observation);
        this.log(`已写入错误观察，Prompt历史条数: ${promptHistory.length}`);
        continue;
      }

      this.log(`解析Action: 调用工具 ${parsedAction.toolName}`);
      this.log(`工具参数: ${JSON.stringify(parsedAction.args)}`);
      const tool = this.tools[parsedAction.toolName];
      if (!tool) {
        this.log(`工具查找失败: ${parsedAction.toolName}`);
      } else {
        this.log(`开始执行工具: ${parsedAction.toolName}`);
      }
      const observation = tool
        ? await tool(parsedAction.args)
        : `错误：未定义的工具 '${parsedAction.toolName}'`;
      this.log(`工具结果字符数: ${observation.length}`);
      const observationText = `Observation: ${observation}`;
      this.log(observationText);
      this.log("=".repeat(40));
      promptHistory.push(observationText);
      this.log(`已写入Observation，Prompt历史条数: ${promptHistory.length}`);
    }

    this.log(`已达到最大循环次数 ${maxIterations}，任务未完成。`);
    return {
      finalAnswer: null,
      promptHistory,
      iterations: maxIterations,
    };
  }
}

async function main(): Promise<void> {
  const { apiKey, baseUrl, model } = resolveLLMConfig();

  if (!apiKey || !baseUrl || !model) {
    console.log(
      "请先配置 LLM_API_KEY/OPENAI_API_KEY、LLM_BASE_URL/OPENAI_BASE_URL 和 LLM_MODEL_ID/MODEL_NAME。",
    );
    return;
  }

  const userPrompt =
    process.argv.slice(2).join(" ") ||
    "你好，请帮我查询一下今天北京的天气，然后根据天气推荐一个合适的旅游景点。";
  const llm = new OpenAICompatibleClient(model, apiKey, baseUrl);
  const runner = new AgentRunner(llm, availableTools);

  console.log(`用户输入: ${userPrompt}\n${"=".repeat(40)}`);
  await runner.run(userPrompt);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

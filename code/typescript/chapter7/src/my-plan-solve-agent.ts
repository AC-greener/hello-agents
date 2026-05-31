import { Agent, Config, Message } from "./core.js";
import type { LLMClient } from "./llm.js";

export const DEFAULT_PLANNER_PROMPT = `你是一个顶级的AI规划专家。请将复杂问题拆解成一个JSON字符串数组。

问题: {question}

请只输出JSON数组，例如: ["步骤1", "步骤2"]`;

export const DEFAULT_EXECUTOR_PROMPT = `你是一位顶级的AI执行专家。请严格执行当前步骤，并仅输出该步骤答案。

# 原始问题:
{question}

# 完整计划:
{plan}

# 历史步骤与结果:
{history}

# 当前步骤:
{current_step}`;

export interface PlanSolvePrompts {
  planner?: string;
  executor?: string;
}

export class MyPlanAndSolveAgent extends Agent {
  constructor(
    name: string,
    llm: LLMClient,
    systemPrompt?: string,
    config?: Config,
    private readonly prompts: PlanSolvePrompts = {},
  ) {
    super(name, llm, systemPrompt, config);
  }

  async run(inputText: string, options: Record<string, unknown> = {}): Promise<string> {
    const plan = await this.plan(inputText, options);
    if (plan.length === 0) {
      const fallback = "无法生成有效的行动计划。";
      this.addMessage(new Message(inputText, "user"));
      this.addMessage(new Message(fallback, "assistant"));
      return fallback;
    }

    let history = "";
    let finalAnswer = "";
    for (const [index, step] of plan.entries()) {
      const prompt = (this.prompts.executor ?? DEFAULT_EXECUTOR_PROMPT)
        .replace("{question}", inputText)
        .replace("{plan}", JSON.stringify(plan))
        .replace("{history}", history || "无")
        .replace("{current_step}", step);
      const result = await this.llm.invoke([{ role: "user", content: prompt }], options);
      history += `步骤 ${index + 1}: ${step}\n结果: ${result}\n\n`;
      finalAnswer = result;
    }

    this.addMessage(new Message(inputText, "user"));
    this.addMessage(new Message(finalAnswer, "assistant"));
    return finalAnswer;
  }

  async plan(question: string, options: Record<string, unknown> = {}): Promise<string[]> {
    const prompt = (this.prompts.planner ?? DEFAULT_PLANNER_PROMPT).replace("{question}", question);
    const response = await this.llm.invoke([{ role: "user", content: prompt }], options);
    return parsePlan(response);
  }
}

export function parsePlan(text: string): string[] {
  const fenced = text.match(/```(?:json|python)?\s*([\s\S]*?)```/);
  const raw = fenced?.[1].trim() ?? text.trim();
  try {
    const parsed = JSON.parse(raw.replace(/'/g, '"')) as unknown;
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
      return parsed;
    }
  } catch {
    return [];
  }
  return [];
}

async function main(): Promise<void> {
  const { MyLLM } = await import("./llm.js");
  const llm = new MyLLM();
  const agent = new MyPlanAndSolveAgent("我的规划执行助手", llm);
  console.log(await agent.run("一个水果店周一卖出了15个苹果。周二卖出的苹果数量是周一的两倍。周三卖出的数量比周二少了5个。请问这三天总共卖出了多少个苹果？"));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

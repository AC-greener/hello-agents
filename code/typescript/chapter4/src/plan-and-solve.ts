import { HelloAgentsLLM, type LLMClient } from "./llm-client.js";

export const PLANNER_PROMPT_TEMPLATE = `
你是一个顶级的AI规划专家。你的任务是将用户提出的复杂问题分解成一个由多个简单步骤组成的行动计划。
请确保计划中的每个步骤都是一个独立的、可执行的子任务，并且严格按照逻辑顺序排列。
你的输出必须是一个Python列表，其中每个元素都是一个描述子任务的字符串。

问题: {question}

请严格按照以下格式输出你的计划，\`\`\`python与\`\`\`作为前后缀是必要的:
\`\`\`python
["步骤1", "步骤2", "步骤3", ...]
\`\`\`
`;

export const EXECUTOR_PROMPT_TEMPLATE = `
你是一位顶级的AI执行专家。你的任务是严格按照给定的计划，一步步地解决问题。
你将收到原始问题、完整的计划、以及到目前为止已经完成的步骤和结果。
请你专注于解决“当前步骤”，并仅输出该步骤的最终答案，不要输出任何额外的解释或对话。

# 原始问题:
{question}

# 完整计划:
{plan}

# 历史步骤与结果:
{history}

# 当前步骤:
{current_step}

请仅输出针对“当前步骤”的回答:
`;

export interface PlanAndSolveOptions {
  logger?: (message: string) => void;
}

export class Planner {
  constructor(
    private readonly llmClient: LLMClient,
    private readonly logger: (message: string) => void = console.log,
  ) {}

  async plan(question: string): Promise<string[]> {
    const prompt = PLANNER_PROMPT_TEMPLATE.replace("{question}", question);
    this.logger("--- 正在生成计划 ---");
    const responseText = await this.llmClient.think([{ role: "user", content: prompt }]);
    this.logger(`计划已生成:\n${responseText}`);
    return parsePythonStringList(responseText);
  }
}

export class Executor {
  constructor(
    private readonly llmClient: LLMClient,
    private readonly logger: (message: string) => void = console.log,
  ) {}

  async execute(question: string, plan: string[]): Promise<string> {
    let history = "";
    let finalAnswer = "";

    this.logger("--- 正在执行计划 ---");
    for (const [index, step] of plan.entries()) {
      this.logger(`-> 正在执行步骤 ${index + 1}/${plan.length}: ${step}`);
      const prompt = EXECUTOR_PROMPT_TEMPLATE.replace("{question}", question)
        .replace("{plan}", JSON.stringify(plan))
        .replace("{history}", history || "无")
        .replace("{current_step}", step);

      const responseText = await this.llmClient.think([{ role: "user", content: prompt }]);
      history += `步骤 ${index + 1}: ${step}\n结果: ${responseText}\n\n`;
      finalAnswer = responseText;
      this.logger(`步骤 ${index + 1} 已完成，结果: ${finalAnswer}`);
    }

    return finalAnswer;
  }
}

export class PlanAndSolveAgent {
  private readonly planner: Planner;
  private readonly executor: Executor;
  private readonly logger: (message: string) => void;

  constructor(llmClient: LLMClient, options: PlanAndSolveOptions = {}) {
    this.logger = options.logger ?? console.log;
    this.planner = new Planner(llmClient, this.logger);
    this.executor = new Executor(llmClient, this.logger);
  }

  async run(question: string): Promise<string | undefined> {
    this.logger(`--- 开始处理问题 ---\n问题: ${question}`);
    const plan = await this.planner.plan(question);
    if (plan.length === 0) {
      this.logger("--- 任务终止 ---\n无法生成有效的行动计划。");
      return undefined;
    }

    const finalAnswer = await this.executor.execute(question, plan);
    this.logger(`--- 任务完成 ---\n最终答案: ${finalAnswer}`);
    return finalAnswer;
  }
}

export function parsePythonStringList(text: string): string[] {
  const fenced = text.match(/```python\s*([\s\S]*?)```/);
  if (!fenced) {
    return [];
  }

  try {
    const parsed = JSON.parse(fenced[1].trim().replace(/'/g, '"')) as unknown;
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
      return parsed;
    }
  } catch {
    return [];
  }

  return [];
}

async function main(): Promise<void> {
  const llm = new HelloAgentsLLM();
  const agent = new PlanAndSolveAgent(llm);
  await agent.run(
    "一个水果店周一卖出了15个苹果。周二卖出的苹果数量是周一的两倍。周三卖出的数量比周二少了5个。请问这三天总共卖出了多少个苹果？",
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

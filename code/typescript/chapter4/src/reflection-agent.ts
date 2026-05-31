import { HelloAgentsLLM, type LLMClient } from "./llm-client.js";

export type MemoryRecordType = "execution" | "reflection";

export interface MemoryRecord {
  type: MemoryRecordType;
  content: string;
}

export class Memory {
  readonly records: MemoryRecord[] = [];

  addRecord(recordType: MemoryRecordType, content: string): void {
    this.records.push({ type: recordType, content });
  }

  getTrajectory(): string {
    return this.records
      .map((record) => {
        if (record.type === "execution") {
          return `--- 上一轮尝试 (代码) ---\n${record.content}`;
        }
        return `--- 评审员反馈 ---\n${record.content}`;
      })
      .join("\n\n")
      .trim();
  }

  getLastExecution(): string | null {
    for (let index = this.records.length - 1; index >= 0; index -= 1) {
      const record = this.records[index];
      if (record.type === "execution") {
        return record.content;
      }
    }
    return null;
  }
}

export const INITIAL_PROMPT_TEMPLATE = `
你是一位资深的Python程序员。请根据以下要求，编写一个Python函数。
你的代码必须包含完整的函数签名、文档字符串，并遵循PEP 8编码规范。

要求: {task}

请直接输出代码，不要包含任何额外的解释。
`;

export const REFLECT_PROMPT_TEMPLATE = `
你是一位极其严格的代码评审专家和资深算法工程师，对代码的性能有极致的要求。
你的任务是审查以下Python代码，并专注于找出其在**算法效率**上的主要瓶颈。

# 原始任务:
{task}

# 待审查的代码:
\`\`\`python
{code}
\`\`\`

请分析该代码的时间复杂度，并思考是否存在一种**算法上更优**的解决方案来显著提升性能。
如果存在，请清晰地指出当前算法的不足，并提出具体的、可行的改进算法建议（例如，使用筛法替代试除法）。
如果代码在算法层面已经达到最优，才能回答“无需改进”。

请直接输出你的反馈，不要包含任何额外的解释。
`;

export const REFINE_PROMPT_TEMPLATE = `
你是一位资深的Python程序员。你正在根据一位代码评审专家的反馈来优化你的代码。

# 原始任务:
{task}

# 你上一轮尝试的代码:
{last_code_attempt}

# 评审员的反馈:
{feedback}

请根据评审员的反馈，生成一个优化后的新版本代码。
你的代码必须包含完整的函数签名、文档字符串，并遵循PEP 8编码规范。
请直接输出优化后的代码，不要包含任何额外的解释。
`;

export interface ReflectionAgentOptions {
  maxIterations?: number;
  logger?: (message: string) => void;
}

export class ReflectionAgent {
  readonly memory = new Memory();
  private readonly maxIterations: number;
  private readonly logger: (message: string) => void;

  constructor(
    private readonly llmClient: LLMClient,
    options: ReflectionAgentOptions = {},
  ) {
    this.maxIterations = options.maxIterations ?? 3;
    this.logger = options.logger ?? console.log;
  }

  async run(task: string): Promise<string | null> {
    this.logger(`--- 开始处理任务 ---\n任务: ${task}`);

    const initialPrompt = INITIAL_PROMPT_TEMPLATE.replace("{task}", task);
    const initialCode = await this.getLLMResponse(initialPrompt);
    this.memory.addRecord("execution", initialCode);

    for (let index = 0; index < this.maxIterations; index += 1) {
      this.logger(`--- 第 ${index + 1}/${this.maxIterations} 轮迭代 ---`);
      const lastCode = this.memory.getLastExecution() ?? "";
      const reflectPrompt = REFLECT_PROMPT_TEMPLATE.replace("{task}", task).replace("{code}", lastCode);
      const feedback = await this.getLLMResponse(reflectPrompt);
      this.memory.addRecord("reflection", feedback);

      if (feedback.includes("无需改进") || feedback.toLowerCase().includes("no need for improvement")) {
        this.logger("反思认为代码已无需改进，任务完成。");
        break;
      }

      const refinePrompt = REFINE_PROMPT_TEMPLATE.replace("{task}", task)
        .replace("{last_code_attempt}", lastCode)
        .replace("{feedback}", feedback);
      const refinedCode = await this.getLLMResponse(refinePrompt);
      this.memory.addRecord("execution", refinedCode);
    }

    const finalCode = this.memory.getLastExecution();
    this.logger(`--- 任务完成 ---\n最终生成的代码:\n${finalCode ?? ""}`);
    return finalCode;
  }

  private async getLLMResponse(prompt: string): Promise<string> {
    return this.llmClient.think([{ role: "user", content: prompt }]);
  }
}

async function main(): Promise<void> {
  const llm = new HelloAgentsLLM();
  const agent = new ReflectionAgent(llm, { maxIterations: 2 });
  await agent.run("编写一个Python函数，找出1到n之间所有的素数 (prime numbers)。");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

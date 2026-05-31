import { Agent, Config, Message } from "./core.js";
import type { LLMClient } from "./llm.js";

export interface ReflectionPrompts {
  initial?: string;
  reflect?: string;
  refine?: string;
}

const DEFAULT_PROMPTS: Required<ReflectionPrompts> = {
  initial: "请完成以下任务：{task}",
  reflect: `请审查下面回答并指出如何改进。

# 原始任务:
{task}

# 当前回答:
{content}`,
  refine: `请根据反馈改进回答。

# 原始任务:
{task}

# 上一轮回答:
{content}

# 反馈意见:
{feedback}`,
};

export class MyReflectionAgent extends Agent {
  constructor(
    name: string,
    llm: LLMClient,
    systemPrompt?: string,
    private readonly maxIterations = 2,
    private readonly customPrompts: ReflectionPrompts = {},
    config?: Config,
  ) {
    super(name, llm, systemPrompt, config);
  }

  async run(inputText: string, options: Record<string, unknown> = {}): Promise<string> {
    const prompts = { ...DEFAULT_PROMPTS, ...this.customPrompts };
    let current = await this.llm.invoke(
      [{ role: "user", content: prompts.initial.replace("{task}", inputText) }],
      options,
    );

    for (let index = 0; index < this.maxIterations; index += 1) {
      const feedback = await this.llm.invoke(
        [
          {
            role: "user",
            content: prompts.reflect.replace("{task}", inputText).replace("{content}", current),
          },
        ],
        options,
      );

      if (feedback.includes("无需改进") || feedback.toLowerCase().includes("no need for improvement")) {
        break;
      }

      current = await this.llm.invoke(
        [
          {
            role: "user",
            content: prompts.refine
              .replace("{task}", inputText)
              .replace("{content}", current)
              .replace("{feedback}", feedback),
          },
        ],
        options,
      );
    }

    this.addMessage(new Message(inputText, "user"));
    this.addMessage(new Message(current, "assistant"));
    return current;
  }
}

async function main(): Promise<void> {
  const { MyLLM } = await import("./llm.js");
  const llm = new MyLLM();
  const agent = new MyReflectionAgent("我的反思助手", llm);
  console.log(await agent.run("写一篇关于人工智能发展历程的简短文章"));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

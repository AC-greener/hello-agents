import { Agent, Config, Message } from "./core.js";
import type { LLMClient } from "./llm.js";
import { ToolRegistry } from "./tools.js";

export const MY_REACT_PROMPT = `你是一个具备推理和行动能力的AI助手。你可以通过思考分析问题，然后调用合适的工具来获取信息，最终给出准确的答案。

## 可用工具
{tools}

## 工作流程
请严格按照以下格式进行回应，每次只能执行一个步骤：

Thought: 你的思考过程，用于分析问题、拆解任务和规划下一步行动。
Action: 你决定采取的行动，必须是以下格式之一：
- \`{tool_name}[{tool_input}]\` - 调用指定工具
- \`Finish[最终答案]\` - 当你有足够信息给出最终答案时

## 当前任务
**Question:** {question}

## 执行历史
{history}

现在开始你的推理和行动：`;

export class MyReActAgent extends Agent {
  readonly currentHistory: string[] = [];
  private readonly promptTemplate: string;

  constructor(
    name: string,
    llm: LLMClient,
    private readonly toolRegistry: ToolRegistry,
    systemPrompt?: string,
    config?: Config,
    private readonly maxSteps = 5,
    customPrompt?: string,
  ) {
    super(name, llm, systemPrompt, config);
    this.promptTemplate = customPrompt ?? MY_REACT_PROMPT;
  }

  async run(inputText: string, options: Record<string, unknown> = {}): Promise<string> {
    this.currentHistory.length = 0;

    for (let step = 0; step < this.maxSteps; step += 1) {
      const prompt = this.promptTemplate
        .replace("{tools}", this.toolRegistry.getToolsDescription())
        .replace("{question}", inputText)
        .replace("{history}", this.currentHistory.join("\n"));
      const responseText = await this.llm.invoke([{ role: "user", content: prompt }], options);
      const { action } = this.parseOutput(responseText);

      if (action?.startsWith("Finish")) {
        const finalAnswer = this.parseActionInput(action);
        this.addMessage(new Message(inputText, "user"));
        this.addMessage(new Message(finalAnswer, "assistant"));
        return finalAnswer;
      }

      if (action) {
        const { toolName, toolInput } = this.parseAction(action);
        const observation = await this.toolRegistry.executeTool(toolName, toolInput);
        this.currentHistory.push(`Action: ${action}`);
        this.currentHistory.push(`Observation: ${observation}`);
      }
    }

    const finalAnswer = "抱歉，我无法在限定步数内完成这个任务。";
    this.addMessage(new Message(inputText, "user"));
    this.addMessage(new Message(finalAnswer, "assistant"));
    return finalAnswer;
  }

  parseOutput(text: string): { thought: string | null; action: string | null } {
    return {
      thought: text.match(/Thought:\s*(.*?)(?=\nAction:|$)/s)?.[1].trim() ?? null,
      action: text.match(/Action:\s*(.*?)$/s)?.[1].trim() ?? null,
    };
  }

  parseAction(actionText: string): { toolName: string; toolInput: string } {
    const match = actionText.match(/^(\w+)\[(.*)\]$/s);
    return { toolName: match?.[1] ?? "", toolInput: match?.[2] ?? "" };
  }

  parseActionInput(actionText: string): string {
    return actionText.match(/^\w+\[(.*)\]$/s)?.[1] ?? "";
  }
}

async function main(): Promise<void> {
  const { MyLLM } = await import("./llm.js");
  const { createCalculatorRegistry } = await import("./my-calculator-tool.js");
  const llm = new MyLLM();
  const agent = new MyReActAgent("我的推理行动助手", llm, createCalculatorRegistry());
  console.log(await agent.run("请帮我计算：(25 + 15) * 3 - 8 的结果是多少？"));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

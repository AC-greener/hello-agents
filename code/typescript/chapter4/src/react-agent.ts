import { HelloAgentsLLM, type LLMClient } from "./llm-client.js";
import { search, ToolExecutor } from "./tools.js";

export const REACT_PROMPT_TEMPLATE = `
请注意，你是一个有能力调用外部工具的智能助手。

可用工具如下：
{tools}

请严格按照以下格式进行回应：

Thought: 你的思考过程，用于分析问题、拆解任务和规划下一步行动。
Action: 你决定采取的行动，必须是以下格式之一：
- \`{tool_name}[{tool_input}]\`：调用一个可用工具。
- \`Finish[最终答案]\`：当你认为已经获得最终答案时。
- 当你收集到足够的信息，能够回答用户的最终问题时，你必须在\`Action:\`字段后使用 \`Finish[最终答案]\` 来输出最终答案。


现在，请开始解决以下问题：
Question: {question}
History: {history}
`;

export interface ReActAgentOptions {
  maxSteps?: number;
  logger?: (message: string) => void;
}

export class ReActAgent {
  readonly history: string[] = [];
  private readonly maxSteps: number;
  private readonly logger: (message: string) => void;

  constructor(
    private readonly llmClient: LLMClient,
    private readonly toolExecutor: ToolExecutor,
    options: ReActAgentOptions = {},
  ) {
    this.maxSteps = options.maxSteps ?? 5;
    this.logger = options.logger ?? console.log;
  }

  async run(question: string): Promise<string | null> {
    this.history.length = 0;

    for (let step = 1; step <= this.maxSteps; step += 1) {
      this.logger(`--- 第 ${step} 步 ---`);
      const prompt = REACT_PROMPT_TEMPLATE.replace("{tools}", this.toolExecutor.getAvailableTools())
        .replace("{question}", question)
        .replace("{history}", this.history.join("\n"));

      const responseText = await this.llmClient.think([{ role: "user", content: prompt }]);
      if (!responseText) {
        this.logger("错误：LLM未能返回有效响应。");
        break;
      }

      const { thought, action } = this.parseOutput(responseText);
      if (thought) {
        this.logger(`思考: ${thought}`);
      }
      if (!action) {
        this.logger("警告：未能解析出有效的Action，流程终止。");
        break;
      }

      if (action.startsWith("Finish")) {
        const finalAnswer = this.parseActionInput(action);
        this.logger(`最终答案: ${finalAnswer}`);
        return finalAnswer;
      }

      const { toolName, toolInput } = this.parseAction(action);
      if (!toolName || toolInput === null) {
        this.history.push("Observation: 无效的Action格式，请检查。");
        continue;
      }

      this.logger(`行动: ${toolName}[${toolInput}]`);
      const observation = await this.toolExecutor.executeTool(toolName, toolInput);
      this.logger(`观察: ${observation}`);
      this.history.push(`Action: ${action}`);
      this.history.push(`Observation: ${observation}`);
    }

    this.logger("已达到最大步数，流程终止。");
    return null;
  }

  parseOutput(text: string): { thought: string | null; action: string | null } {
    const thoughtMatch = text.match(/Thought:\s*(.*?)(?=\nAction:|$)/s);
    const actionMatch = text.match(/Action:\s*(.*?)$/s);
    return {
      thought: thoughtMatch?.[1].trim() ?? null,
      action: actionMatch?.[1].trim() ?? null,
    };
  }

  parseAction(actionText: string): { toolName: string | null; toolInput: string | null } {
    const match = actionText.match(/^(\w+)\[(.*)\]$/s);
    return {
      toolName: match?.[1] ?? null,
      toolInput: match?.[2] ?? null,
    };
  }

  parseActionInput(actionText: string): string {
    return actionText.match(/^\w+\[(.*)\]$/s)?.[1] ?? "";
  }
}

async function main(): Promise<void> {
  const llm = new HelloAgentsLLM();
  const toolExecutor = new ToolExecutor();
  toolExecutor.registerTool(
    "Search",
    "一个网页搜索引擎。当你需要回答关于时事、事实以及在你的知识库中找不到的信息时，应使用此工具。",
    search,
  );
  const agent = new ReActAgent(llm, toolExecutor);
  await agent.run("华为最新的手机是哪一款？它的主要卖点是什么？");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

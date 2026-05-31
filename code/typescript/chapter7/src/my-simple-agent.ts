import { Agent, Config, Message } from "./core.js";
import type { LLMClient } from "./llm.js";
import { ToolRegistry } from "./tools.js";

export interface ToolCall {
  toolName: string;
  parameters: string;
  original: string;
}

export class MySimpleAgent extends Agent {
  private toolRegistry?: ToolRegistry;
  private enableToolCalling: boolean;

  constructor(
    name: string,
    llm: LLMClient,
    systemPrompt?: string,
    config?: Config,
    toolRegistry?: ToolRegistry,
    enableToolCalling = true,
  ) {
    super(name, llm, systemPrompt, config);
    this.toolRegistry = toolRegistry;
    this.enableToolCalling = enableToolCalling && Boolean(toolRegistry);
  }

  async run(inputText: string, maxToolIterations = 3, options: Record<string, unknown> = {}): Promise<string> {
    const messages = this.buildMessages(inputText, this.getEnhancedSystemPrompt());
    if (!this.enableToolCalling) {
      const response = await this.llm.invoke(messages, options);
      this.addMessage(new Message(inputText, "user"));
      this.addMessage(new Message(response, "assistant"));
      return response;
    }

    return this.runWithTools(messages, inputText, maxToolIterations, options);
  }

  getEnhancedSystemPrompt(): string {
    const basePrompt = this.systemPrompt ?? "你是一个有用的AI助手。";
    if (!this.enableToolCalling || !this.toolRegistry) {
      return basePrompt;
    }

    const toolsDescription = this.toolRegistry.getToolsDescription();
    if (!toolsDescription || toolsDescription === "暂无可用工具") {
      return basePrompt;
    }

    return `${basePrompt}

## 可用工具
你可以使用以下工具来帮助回答问题：
${toolsDescription}

## 工具调用格式
当需要使用工具时，请使用以下格式：
\`[TOOL_CALL:{tool_name}:{parameters}]\`
例如：\`[TOOL_CALL:search:Python编程]\` 或 \`[TOOL_CALL:memory:recall=用户信息]\`

工具调用结果会自动插入到对话中，然后你可以基于结果继续回答。`;
  }

  parseToolCalls(text: string): ToolCall[] {
    return Array.from(text.matchAll(/\[TOOL_CALL:([^:]+):([^\]]+)\]/g)).map((match) => ({
      toolName: match[1].trim(),
      parameters: match[2].trim(),
      original: match[0],
    }));
  }

  parseToolParameters(toolName: string, parameters: string): Record<string, string> {
    if (parameters.includes("=")) {
      return Object.fromEntries(
        parameters
          .split(",")
          .map((pair) => pair.split("="))
          .filter(([key, value]) => key !== undefined && value !== undefined)
          .map(([key, value]) => [key.trim(), value.trim()]),
      );
    }

    if (toolName === "search") {
      return { query: parameters };
    }
    if (toolName === "memory") {
      return { action: "search", query: parameters };
    }
    return { input: parameters };
  }

  async streamRun(inputText: string, options: Record<string, unknown> = {}): Promise<string> {
    const messages = this.buildMessages(inputText);
    let fullResponse = "";
    for await (const chunk of this.llm.streamInvoke(messages, options)) {
      fullResponse += chunk;
    }
    this.addMessage(new Message(inputText, "user"));
    this.addMessage(new Message(fullResponse, "assistant"));
    return fullResponse;
  }

  addTool(tool: { name: string; description: string; run(input: unknown): Promise<string> | string }): void {
    if (!this.toolRegistry) {
      this.toolRegistry = new ToolRegistry();
    }
    this.toolRegistry.registerTool(tool);
    this.enableToolCalling = true;
  }

  hasTools(): boolean {
    return this.enableToolCalling && Boolean(this.toolRegistry);
  }

  removeTool(toolName: string): boolean {
    return this.toolRegistry?.unregister(toolName) ?? false;
  }

  listTools(): string[] {
    return this.toolRegistry?.listTools() ?? [];
  }

  private async runWithTools(
    messages: Array<{ role: "system" | "user" | "assistant"; content: string }>,
    inputText: string,
    maxToolIterations: number,
    options: Record<string, unknown>,
  ): Promise<string> {
    let currentIteration = 0;
    let finalResponse = "";

    while (currentIteration < maxToolIterations) {
      const response = await this.llm.invoke(messages, options);
      const toolCalls = this.parseToolCalls(response);

      if (toolCalls.length > 0) {
        const toolResults: string[] = [];
        let cleanResponse = response;
        for (const call of toolCalls) {
          const result = await this.executeToolCall(call.toolName, call.parameters);
          toolResults.push(result);
          cleanResponse = cleanResponse.replace(call.original, "");
        }
        messages.push({ role: "assistant", content: cleanResponse });
        messages.push({
          role: "user",
          content: `工具执行结果：\n${toolResults.join("\n\n")}\n\n请基于这些结果给出完整的回答。`,
        });
        currentIteration += 1;
        continue;
      }

      finalResponse = response;
      break;
    }

    if (currentIteration >= maxToolIterations && !finalResponse) {
      finalResponse = await this.llm.invoke(messages, options);
    }

    this.addMessage(new Message(inputText, "user"));
    this.addMessage(new Message(finalResponse, "assistant"));
    return finalResponse;
  }

  private async executeToolCall(toolName: string, parameters: string): Promise<string> {
    if (!this.toolRegistry) {
      return "错误：未配置工具注册表";
    }
    try {
      if (toolName === "calculator") {
        const result = await this.toolRegistry.executeTool(toolName, parameters);
        return `工具 ${toolName} 执行结果：\n${result}`;
      }
      const parsed = this.parseToolParameters(toolName, parameters);
      const result = await this.toolRegistry.executeTool(toolName, parsed);
      return `工具 ${toolName} 执行结果：\n${result}`;
    } catch (error) {
      return `工具调用失败：${String(error)}`;
    }
  }
}

async function main(): Promise<void> {
  const { MyLLM } = await import("./llm.js");
  const llm = new MyLLM();
  const agent = new MySimpleAgent("基础助手", llm, "你是一个友好的AI助手，请用简洁明了的方式回答问题。");
  console.log(await agent.run("你好，请介绍一下自己"));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}

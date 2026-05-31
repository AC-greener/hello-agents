export type ToolInput = string | Record<string, unknown>;
export type ToolFunction = (input: ToolInput) => Promise<string> | string;

export interface ToolLike {
  name: string;
  description: string;
  run(input: ToolInput): Promise<string> | string;
}

class FunctionTool implements ToolLike {
  constructor(
    readonly name: string,
    readonly description: string,
    private readonly func: ToolFunction,
  ) {}

  run(input: ToolInput): Promise<string> | string {
    return this.func(input);
  }
}

export class ToolRegistry {
  private readonly tools = new Map<string, ToolLike>();

  registerTool(tool: ToolLike): void {
    this.tools.set(tool.name, tool);
  }

  registerFunction(name: string, description: string, func: ToolFunction): void {
    this.registerTool(new FunctionTool(name, description, func));
  }

  unregister(name: string): boolean {
    return this.tools.delete(name);
  }

  getTool(name: string): ToolLike | undefined {
    return this.tools.get(name);
  }

  async executeTool(name: string, input: ToolInput): Promise<string> {
    const tool = this.getTool(name);
    if (!tool) {
      return `错误：未找到工具 '${name}'`;
    }
    return tool.run(input);
  }

  getToolsDescription(): string {
    if (this.tools.size === 0) {
      return "暂无可用工具";
    }
    return Array.from(this.tools.values())
      .map((tool) => `- ${tool.name}: ${tool.description}`)
      .join("\n");
  }

  listTools(): string[] {
    return Array.from(this.tools.keys());
  }
}

import "dotenv/config";

export type ToolFunction = (input: string) => Promise<string> | string;

interface ToolInfo {
  description: string;
  func: ToolFunction;
}

interface SerpApiResult {
  answer_box_list?: string[];
  answer_box?: { answer?: string };
  knowledge_graph?: { description?: string };
  organic_results?: Array<{ title?: string; snippet?: string }>;
}

export function parseSerpApiResults(results: SerpApiResult, query: string): string {
  if (results.answer_box_list) {
    return results.answer_box_list.join("\n");
  }
  if (results.answer_box?.answer) {
    return results.answer_box.answer;
  }
  if (results.knowledge_graph?.description) {
    return results.knowledge_graph.description;
  }
  if (results.organic_results?.length) {
    return results.organic_results
      .slice(0, 3)
      .map((result, index) => `[${index + 1}] ${result.title ?? ""}\n${result.snippet ?? ""}`)
      .join("\n\n");
  }
  return `对不起，没有找到关于 '${query}' 的信息。`;
}

export async function search(query: string): Promise<string> {
  const apiKey = process.env.SERPAPI_API_KEY;
  if (!apiKey) {
    return "错误：SERPAPI_API_KEY 未在 .env 文件中配置。";
  }

  const params = new URLSearchParams({
    engine: "google",
    q: query,
    api_key: apiKey,
    gl: "cn",
    hl: "zh-cn",
  });

  try {
    const response = await fetch(`https://serpapi.com/search.json?${params.toString()}`);
    if (!response.ok) {
      return `搜索时发生错误: HTTP ${response.status}`;
    }
    const results = (await response.json()) as SerpApiResult;
    return parseSerpApiResults(results, query);
  } catch (error) {
    return `搜索时发生错误: ${String(error)}`;
  }
}

export class ToolExecutor {
  private readonly tools = new Map<string, ToolInfo>();

  registerTool(name: string, description: string, func: ToolFunction): void {
    this.tools.set(name, { description, func });
  }

  getTool(name: string): ToolFunction | undefined {
    return this.tools.get(name)?.func;
  }

  async executeTool(name: string, input: string): Promise<string> {
    const tool = this.getTool(name);
    if (!tool) {
      return `错误：未找到名为 '${name}' 的工具。`;
    }
    return tool(input);
  }

  getAvailableTools(): string {
    return Array.from(this.tools.entries())
      .map(([name, info]) => `- ${name}: ${info.description}`)
      .join("\n");
  }
}

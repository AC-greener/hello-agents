import { ToolRegistry } from "./tools.js";

export interface SearchConfig {
  tavilyApiKey?: string;
  serpApiKey?: string;
}

export class MyAdvancedSearchTool {
  readonly name = "my_advanced_search";
  readonly description = "智能搜索工具，支持多个搜索源，自动选择最佳结果";
  readonly searchSources: Array<"tavily" | "serpapi"> = [];
  private readonly tavilyApiKey?: string;
  private readonly serpApiKey?: string;

  constructor(config: SearchConfig = {}) {
    this.tavilyApiKey = config.tavilyApiKey ?? process.env.TAVILY_API_KEY;
    this.serpApiKey = config.serpApiKey ?? process.env.SERPAPI_API_KEY;
    if (this.tavilyApiKey) this.searchSources.push("tavily");
    if (this.serpApiKey) this.searchSources.push("serpapi");
  }

  async search(query: string): Promise<string> {
    if (!query.trim()) {
      return "错误：搜索查询不能为空";
    }
    if (this.searchSources.length === 0) {
      return `没有可用的搜索源，请配置以下API密钥之一：

1. Tavily API: 设置环境变量 TAVILY_API_KEY
2. SerpAPI: 设置环境变量 SERPAPI_API_KEY`;
    }

    for (const source of this.searchSources) {
      try {
        const result =
          source === "tavily" ? await this.searchWithTavily(query) : await this.searchWithSerpApi(query);
        if (result && !result.includes("未找到")) {
          return source === "tavily" ? `Tavily AI搜索结果：\n\n${result}` : `SerpApi Google搜索结果：\n\n${result}`;
        }
      } catch {
        continue;
      }
    }

    return "所有搜索源都失败了，请检查网络连接和API密钥配置";
  }

  private async searchWithTavily(query: string): Promise<string> {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.tavilyApiKey}`,
      },
      body: JSON.stringify({ query, max_results: 3 }),
    });
    const data = (await response.json()) as { answer?: string; results?: Array<{ title?: string; content?: string }> };
    let result = data.answer ? `AI直接答案：${data.answer}\n\n` : "";
    result += "相关结果：\n";
    result += (data.results ?? [])
      .slice(0, 3)
      .map((item, index) => `[${index + 1}] ${item.title ?? ""}\n    ${(item.content ?? "").slice(0, 150)}...`)
      .join("\n\n");
    return result;
  }

  private async searchWithSerpApi(query: string): Promise<string> {
    const params = new URLSearchParams({ q: query, api_key: this.serpApiKey ?? "", num: "3" });
    const response = await fetch(`https://serpapi.com/search.json?${params.toString()}`);
    const data = (await response.json()) as { organic_results?: Array<{ title?: string; snippet?: string }> };
    return `Google搜索结果：\n${(data.organic_results ?? [])
      .slice(0, 3)
      .map((item, index) => `[${index + 1}] ${item.title ?? ""}\n    ${item.snippet ?? ""}`)
      .join("\n\n")}`;
  }
}

export function createAdvancedSearchRegistry(config: SearchConfig = {}): ToolRegistry {
  const registry = new ToolRegistry();
  const searchTool = new MyAdvancedSearchTool(config);
  registry.registerFunction(
    "advanced_search",
    "高级搜索工具，整合Tavily和SerpAPI多个搜索源，提供更全面的搜索结果",
    (input) => searchTool.search(String(input)),
  );
  return registry;
}

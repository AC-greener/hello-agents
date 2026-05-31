import "dotenv/config";
import OpenAI from "openai";

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface LLMClient {
  think(messages: ChatMessage[], temperature?: number): Promise<string>;
}

export interface LLMConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  timeoutSeconds: number;
}

export function resolveLLMConfig(env: NodeJS.ProcessEnv = process.env): LLMConfig {
  return {
    apiKey: env.LLM_API_KEY ?? env.OPENAI_API_KEY,
    baseUrl: env.LLM_BASE_URL ?? env.OPENAI_BASE_URL,
    model: env.LLM_MODEL_ID ?? env.MODEL_NAME ?? env.OPENAI_MODEL,
    timeoutSeconds: Number(env.LLM_TIMEOUT ?? 60),
  };
}

export class HelloAgentsLLM implements LLMClient {
  private readonly client: OpenAI;
  private readonly model: string;

  constructor(config: Partial<LLMConfig> = {}) {
    const resolved = { ...resolveLLMConfig(), ...config };
    if (!resolved.model || !resolved.apiKey || !resolved.baseUrl) {
      throw new Error("模型ID、API密钥和服务地址必须被提供或在.env文件中定义。");
    }

    this.model = resolved.model;
    this.client = new OpenAI({
      apiKey: resolved.apiKey,
      baseURL: resolved.baseUrl,
      timeout: (resolved.timeoutSeconds ?? 60) * 1000,
    });
  }

  async think(messages: ChatMessage[], temperature = 0): Promise<string> {
    console.log(`正在调用 ${this.model} 模型...`);
    try {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages,
        temperature,
        stream: true,
      });

      const chunks: string[] = [];
      for await (const chunk of response) {
        const content = chunk.choices[0]?.delta?.content ?? "";
        if (content) {
          process.stdout.write(content);
          chunks.push(content);
        }
      }
      process.stdout.write("\n");
      return chunks.join("");
    } catch (error) {
      console.log(`调用LLM API时发生错误: ${String(error)}`);
      return "";
    }
  }
}

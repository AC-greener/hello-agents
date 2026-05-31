import "dotenv/config";
import OpenAI from "openai";

export type ChatRole = "system" | "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  content: string;
}

export interface LLMClient {
  invoke(messages: ChatMessage[], options?: Record<string, unknown>): Promise<string>;
  streamInvoke(messages: ChatMessage[], options?: Record<string, unknown>): AsyncIterable<string>;
}

export interface LLMConfigOptions {
  model?: string;
  apiKey?: string;
  baseUrl?: string;
  provider?: string;
  temperature?: number;
  maxTokens?: number;
  timeout?: number;
}

export function resolveProviderConfig(options: LLMConfigOptions = {}, env: NodeJS.ProcessEnv = process.env) {
  const provider = options.provider ?? "auto";
  if (provider === "modelscope") {
    return {
      provider,
      apiKey: options.apiKey ?? env.MODELSCOPE_API_KEY,
      baseUrl: options.baseUrl ?? "https://api-inference.modelscope.cn/v1/",
      model: options.model ?? env.LLM_MODEL_ID ?? "Qwen/Qwen2.5-VL-72B-Instruct",
      temperature: options.temperature ?? 0.7,
      maxTokens: options.maxTokens,
      timeout: options.timeout ?? 60,
    };
  }

  return {
    provider,
    apiKey: options.apiKey ?? env.LLM_API_KEY ?? env.OPENAI_API_KEY,
    baseUrl: options.baseUrl ?? env.LLM_BASE_URL ?? env.OPENAI_BASE_URL,
    model: options.model ?? env.LLM_MODEL_ID ?? env.MODEL_NAME ?? env.OPENAI_MODEL,
    temperature: options.temperature ?? 0.7,
    maxTokens: options.maxTokens,
    timeout: options.timeout ?? Number(env.LLM_TIMEOUT ?? 60),
  };
}

export class MyLLM implements LLMClient {
  readonly provider: string;
  readonly model: string;
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly temperature: number;
  readonly maxTokens?: number;
  readonly timeout: number;
  private readonly client: OpenAI;

  constructor(options: LLMConfigOptions = {}) {
    const config = resolveProviderConfig(options);
    if (!config.apiKey) {
      throw new Error(`${config.provider} API key not found. Please set the matching environment variable.`);
    }
    if (!config.baseUrl || !config.model) {
      throw new Error("模型ID和服务地址必须被提供或在.env文件中定义。");
    }

    this.provider = config.provider;
    this.model = config.model;
    this.apiKey = config.apiKey;
    this.baseUrl = config.baseUrl;
    this.temperature = config.temperature;
    this.maxTokens = config.maxTokens;
    this.timeout = config.timeout;
    this.client = new OpenAI({
      apiKey: this.apiKey,
      baseURL: this.baseUrl,
      timeout: this.timeout * 1000,
    });
  }

  async invoke(messages: ChatMessage[], options: Record<string, unknown> = {}): Promise<string> {
    const response = await this.client.chat.completions.create({
      model: this.model,
      messages,
      temperature: (options.temperature as number | undefined) ?? this.temperature,
      max_tokens: (options.maxTokens as number | undefined) ?? this.maxTokens,
    });
    return response.choices[0]?.message?.content ?? "";
  }

  async *streamInvoke(messages: ChatMessage[], options: Record<string, unknown> = {}): AsyncIterable<string> {
    const stream = await this.client.chat.completions.create({
      model: this.model,
      messages,
      temperature: (options.temperature as number | undefined) ?? this.temperature,
      max_tokens: (options.maxTokens as number | undefined) ?? this.maxTokens,
      stream: true,
    });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content ?? "";
      if (content) {
        yield content;
      }
    }
  }
}

import type { ChatMessage, LLMClient } from "./llm.js";

export type MessageRole = "system" | "user" | "assistant" | "tool";

export class Message {
  readonly timestamp: Date;

  constructor(
    readonly content: string,
    readonly role: MessageRole,
    timestamp: Date = new Date(),
  ) {
    this.timestamp = timestamp;
  }
}

export interface ConfigOptions {
  temperature?: number;
  maxTokens?: number;
  timeout?: number;
  verbose?: boolean;
}

export class Config {
  readonly temperature: number;
  readonly maxTokens?: number;
  readonly timeout: number;
  readonly verbose: boolean;

  constructor(options: ConfigOptions = {}) {
    this.temperature = options.temperature ?? 0.7;
    this.maxTokens = options.maxTokens;
    this.timeout = options.timeout ?? 60;
    this.verbose = options.verbose ?? false;
  }
}

export abstract class Agent {
  protected readonly history: Message[] = [];

  constructor(
    readonly name: string,
    protected readonly llm: LLMClient,
    readonly systemPrompt?: string,
    readonly config: Config = new Config(),
  ) {}

  abstract run(inputText: string, ...args: unknown[]): Promise<string>;

  addMessage(message: Message): void {
    this.history.push(message);
  }

  getHistory(): Message[] {
    return [...this.history];
  }

  clearHistory(): void {
    this.history.length = 0;
  }

  protected buildMessages(inputText: string, systemPrompt = this.systemPrompt): ChatMessage[] {
    const messages: ChatMessage[] = [];
    if (systemPrompt) {
      messages.push({ role: "system", content: systemPrompt });
    }
    for (const message of this.history) {
      if (message.role === "tool") {
        continue;
      }
      messages.push({ role: message.role, content: message.content });
    }
    messages.push({ role: "user", content: inputText });
    return messages;
  }
}

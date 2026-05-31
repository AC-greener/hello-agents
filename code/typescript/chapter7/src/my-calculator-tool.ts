import { ToolRegistry } from "./tools.js";

type Token = { type: "number"; value: number } | { type: "identifier"; value: string } | { type: "symbol"; value: string };

export function myCalculate(expression: string): string {
  if (!expression.trim()) {
    return "计算表达式不能为空";
  }

  try {
    const parser = new ExpressionParser(tokenize(expression));
    const result = parser.parseExpression();
    parser.expectEnd();
    return String(result);
  } catch {
    return "计算失败，请检查表达式格式";
  }
}

export function createCalculatorRegistry(): ToolRegistry {
  const registry = new ToolRegistry();
  registry.registerFunction("my_calculator", "简单的数学计算工具，支持基本运算(+,-,*,/)和sqrt函数", (input) =>
    myCalculate(String(input)),
  );
  return registry;
}

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < expression.length) {
    const char = expression[index];
    if (/\s/.test(char)) {
      index += 1;
      continue;
    }
    if (/[0-9.]/.test(char)) {
      let value = char;
      index += 1;
      while (index < expression.length && /[0-9.]/.test(expression[index])) {
        value += expression[index++];
      }
      tokens.push({ type: "number", value: Number(value) });
      continue;
    }
    if (/[A-Za-z_]/.test(char)) {
      let value = char;
      index += 1;
      while (index < expression.length && /[A-Za-z0-9_]/.test(expression[index])) {
        value += expression[index++];
      }
      tokens.push({ type: "identifier", value });
      continue;
    }
    if ("+-*/(),".includes(char)) {
      tokens.push({ type: "symbol", value: char });
      index += 1;
      continue;
    }
    throw new Error("invalid token");
  }
  return tokens;
}

class ExpressionParser {
  private index = 0;

  constructor(private readonly tokens: Token[]) {}

  parseExpression(): number {
    let value = this.parseTerm();
    while (this.matchSymbol("+") || this.matchSymbol("-")) {
      const operator = this.previous().value;
      const right = this.parseTerm();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }

  parseTerm(): number {
    let value = this.parseFactor();
    while (this.matchSymbol("*") || this.matchSymbol("/")) {
      const operator = this.previous().value;
      const right = this.parseFactor();
      value = operator === "*" ? value * right : value / right;
    }
    return value;
  }

  parseFactor(): number {
    if (this.matchSymbol("+")) return this.parseFactor();
    if (this.matchSymbol("-")) return -this.parseFactor();
    if (this.matchSymbol("(")) {
      const value = this.parseExpression();
      this.consumeSymbol(")");
      return value;
    }
    const token = this.advance();
    if (!token) throw new Error("unexpected end");
    if (token.type === "number") return token.value;
    if (token.type === "identifier") {
      if (token.value === "pi") return Math.PI;
      if (token.value === "sqrt") {
        this.consumeSymbol("(");
        const value = this.parseExpression();
        this.consumeSymbol(")");
        return Math.sqrt(value);
      }
    }
    throw new Error("invalid factor");
  }

  expectEnd(): void {
    if (this.index !== this.tokens.length) {
      throw new Error("trailing token");
    }
  }

  private matchSymbol(symbol: string): boolean {
    if (this.tokens[this.index]?.type === "symbol" && this.tokens[this.index].value === symbol) {
      this.index += 1;
      return true;
    }
    return false;
  }

  private consumeSymbol(symbol: string): void {
    if (!this.matchSymbol(symbol)) {
      throw new Error(`expected ${symbol}`);
    }
  }

  private advance(): Token | undefined {
    return this.tokens[this.index++];
  }

  private previous(): Token {
    return this.tokens[this.index - 1];
  }
}

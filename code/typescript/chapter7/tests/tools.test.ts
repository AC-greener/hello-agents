import test from "node:test";
import assert from "node:assert/strict";
import { myCalculate } from "../src/my-calculator-tool.ts";
import { MyAdvancedSearchTool, createAdvancedSearchRegistry } from "../src/my-advanced-search.ts";
import { ToolRegistry } from "../src/tools.ts";

test("myCalculate supports arithmetic, sqrt, and pi", () => {
  assert.equal(myCalculate("2 + 3"), "5");
  assert.equal(myCalculate("10 - 4"), "6");
  assert.equal(myCalculate("5 * 6"), "30");
  assert.equal(myCalculate("15 / 3"), "5");
  assert.equal(myCalculate("sqrt(16)"), "4");
  assert.equal(myCalculate("pi"), String(Math.PI));
  assert.equal(myCalculate(""), "计算表达式不能为空");
});

test("ToolRegistry registers functions and exposes descriptions", async () => {
  const registry = new ToolRegistry();
  registry.registerFunction("echo", "回显工具", (input: string) => `echo:${input}`);

  assert.equal(registry.getToolsDescription(), "- echo: 回显工具");
  assert.equal(await registry.executeTool("echo", "hi"), "echo:hi");
  assert.deepEqual(registry.listTools(), ["echo"]);
});

test("MyAdvancedSearchTool returns configuration guidance when no sources exist", async () => {
  const tool = new MyAdvancedSearchTool({ tavilyApiKey: "", serpApiKey: "" });

  assert.match(await tool.search("机器学习"), /没有可用的搜索源/);
});

test("createAdvancedSearchRegistry registers advanced_search", async () => {
  const registry = createAdvancedSearchRegistry({ tavilyApiKey: "", serpApiKey: "" });

  assert.deepEqual(registry.listTools(), ["advanced_search"]);
});

import test from "node:test";
import assert from "node:assert/strict";
import { ToolExecutor, parseSerpApiResults } from "../src/tools.ts";

test("ToolExecutor registers, lists, retrieves, and executes tools", async () => {
  const executor = new ToolExecutor();

  executor.registerTool("Echo", "回显输入", async (input: string) => `echo:${input}`);

  assert.equal(executor.getAvailableTools(), "- Echo: 回显输入");
  assert.equal(await executor.executeTool("Echo", "hello"), "echo:hello");
  assert.equal(executor.getTool("Missing"), undefined);
});

test("parseSerpApiResults prefers direct answers before organic snippets", () => {
  assert.equal(parseSerpApiResults({ answer_box_list: ["A", "B"] }, "q"), "A\nB");
  assert.equal(parseSerpApiResults({ answer_box: { answer: "direct" } }, "q"), "direct");
  assert.equal(
    parseSerpApiResults({ knowledge_graph: { description: "knowledge" } }, "q"),
    "knowledge",
  );
  assert.equal(
    parseSerpApiResults(
      {
        organic_results: [
          { title: "T1", snippet: "S1" },
          { title: "T2", snippet: "S2" },
          { title: "T3", snippet: "S3" },
          { title: "T4", snippet: "S4" },
        ],
      },
      "q",
    ),
    "[1] T1\nS1\n\n[2] T2\nS2\n\n[3] T3\nS3",
  );
});

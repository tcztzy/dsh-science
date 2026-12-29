import { join } from "node:path";
import { readdir } from "node:fs/promises";
import { expect, it } from "vitest";
import type { Call } from "../src/kernel-tools";
import { ResearchStore } from "../src/research";
import { publishReport, reviewOutputs } from "../src/review-output";
import { tempDir } from "./temp-dir";

const call: Call = {agent: {session: {id: "review", header: {cwd: "/not-accessed"}}}, signal: new AbortController().signal};

it("recomputes arithmetic and sample statistics from explicit numbers", async () => {
  const store = new ResearchStore(tempDir());
  const [calculate] = reviewOutputs(store, "review");
  for (const [operation, values, expected] of [
    ["sum", [2, 3, 7], 12], ["product", [2, 3, 7], 42], ["mean", [2, 3, 7], 4],
    ["median", [7, 2, 3], 3], ["median", [7, 2, 4, 3], 3.5],
    ["min", [2, -3, 7], -3], ["max", [2, -3, 7], 7],
    ["difference", [7, 2], 5], ["ratio", [7, 2], 3.5],
    ["sample_variance", [2, 4, 6], 4], ["sample_sd", [2, 4, 6], 2],
  ] as const) {
    expect(JSON.parse((await calculate.execute({operation, values}, call)).text)).toEqual({operation, count: values.length, result: expected});
  }
  expect(await store.versions("review")).toEqual([]);
  store.close();
});

it("rejects undefined statistics, nonfinite results, executable input and other sessions", async () => {
  const store = new ResearchStore(tempDir());
  const [calculate, publish] = reviewOutputs(store, "review");
  for (const input of [
    {operation: "mean", values: []}, {operation: "sum", values: [NaN]},
    {operation: "sum", values: [Infinity]}, {operation: "sum", values: [Number.MAX_VALUE, Number.MAX_VALUE]},
    {operation: "ratio", values: [2, 0]}, {operation: "difference", values: [2]},
    {operation: "sample_sd", values: [2]}, {operation: "eval", values: [1]},
    {operation: "sum", values: [1], code: "process.exit()"},
  ]) await expect(calculate.execute(input, call)).rejects.toThrow(/.+/u);
  const other = {...call, agent: {session: {...call.agent!.session, id: "source"}}};
  await expect(calculate.execute({operation: "sum", values: [1]}, other)).rejects.toThrow("different session");
  await expect(publish.execute({name: "report.md", content: "text"}, other)).rejects.toThrow("different session");
  await expect(calculate.execute({operation: "sum", values: [1]}, {...call, signal: AbortSignal.abort()})).rejects.toThrow(/.+/u);
  store.close();
});

it("archives exact review output bytes and returns native card metadata without workspace access", async () => {
  const home = tempDir();
  const store = new ResearchStore(join(home, "archive"));
  const [, publish] = reviewOutputs(store, "review");
  for (const [name, content] of [
    ["report.md", "# Review\nVerified two measurements.\n"], ["data.csv", "x,y\n1,2\n"],
    ["recompute.py", "print(1 + 2)\n"], ["chart.svg", '<svg xmlns="http://www.w3.org/2000/svg"><text x="0" y="12">3</text></svg>'],
  ]) {
    const result = await publish.execute({name, content}, call);
    expect((await store.bytes("review", result.id)).data.toString()).toBe(content);
    expect(publish.output.presentationMeta({}, result)).toEqual({versions: [result.id]});
    await expect(store.bytes("source", result.id)).rejects.toMatchObject({code: "ENOENT"});
  }
  expect(await readdir(home)).toEqual(["archive"]);
  const report = await publishReport(store, "review", "Final review.");
  expect((await store.bytes("review", report.id)).data.toString()).toBe("Final review.");
  store.close();
  const reopened = new ResearchStore(join(home, "archive"));
  expect(await reopened.versions("review")).toHaveLength(5);
  expect((await reopened.bytes("review", report.id)).record.asset.path).toBe("review-report.md");
  reopened.close();
});

it("rejects paths and unsupported output rather than reading or executing files", async () => {
  const store = new ResearchStore(tempDir());
  const [, publish] = reviewOutputs(store, "review");
  for (const name of ["../source.md", "/tmp/report.md", "folder/report.md", "folder\\report.md", "..", "report\0.md", "report.exe"]) {
    await expect(publish.execute({name, content: "text"}, call)).rejects.toThrow(/.+/u);
  }
  await expect(publish.execute({name: "report.md", content: ""}, call)).rejects.toThrow(/.+/u);
  await expect(publish.execute({name: "report.md", content: "text", path: "/etc/passwd"}, call)).rejects.toThrow(/.+/u);
  expect(await store.versions("review")).toEqual([]);
  store.close();
});

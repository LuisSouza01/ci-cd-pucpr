import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";

// These tests only read files in the repository. They never run Docker,
// never call the Discord webhook and never publish anything.

const root = resolve(__dirname, "..");

type Step = { name?: string; uses?: string; run?: string; with?: Record<string, unknown> };
type Job = { needs?: string | string[]; steps?: Step[] };
type Workflow = { on?: Record<string, { branches?: string[] }>; jobs?: Record<string, Job> };

function readText(path: string): string {
  return readFileSync(resolve(root, path), "utf8");
}

function readWorkflow(path: string): Workflow {
  return parse(readText(path)) as Workflow;
}

function job(workflow: Workflow, name: string): Job {
  const found = workflow.jobs?.[name];
  if (!found) throw new Error(`job "${name}" not found`);
  return found;
}

function steps(j: Job): Step[] {
  return j.steps ?? [];
}

const ci = readWorkflow(".github/workflows/ci.yml");

describe("ci workflow trigger", () => {
  it("runs on push and pull request to main", () => {
    expect(ci.on?.push?.branches).toContain("main");
    expect(ci.on?.pull_request?.branches).toContain("main");
  });
});

describe("container", () => {
  it("starts the file the build emits", () => {
    const cmdLine = readText("dockerfile")
      .split("\n")
      .find((line) => line.trim().startsWith("CMD"));
    expect(cmdLine).toBeDefined();
    const cmd = JSON.parse((cmdLine ?? "").trim().slice("CMD".length)) as string[];
    expect(cmd).toEqual(["node", "dist/index.js"]);
    // tsc compiles src/ into dist/, so dist/index.js comes from src/index.ts
    expect(existsSync(resolve(root, "src/index.ts"))).toBe(true);
  });

  it("is built from the dockerfile in ci", () => {
    const runs = steps(job(ci, "container")).map((s) => s.run ?? "");
    expect(runs.some((r) => /docker build\b.*-f dockerfile\b.*-t ci-cd-pucpr\b/.test(r))).toBe(true);
  });

  it("is started in ci after it is built", () => {
    const runs = steps(job(ci, "container")).map((s) => s.run ?? "");
    const build = runs.findIndex((r) => r.includes("docker build"));
    const start = runs.findIndex((r) => /docker run\b.*ci-cd-pucpr\b/.test(r));
    expect(build).toBeGreaterThanOrEqual(0);
    expect(start).toBeGreaterThan(build);
  });
});

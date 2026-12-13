import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parse } from "yaml";

// These tests only read files in the repository. They never run Docker,
// never call the Discord webhook and never publish anything. The only command
// they run is the artifact check, in a throwaway folder, to see it stop.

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

const cd = readWorkflow(".github/workflows/cd.yml");

function runCheck(command: string, withBuild: boolean): number {
  const dir = mkdtempSync(join(tmpdir(), "artifact-check-"));
  try {
    if (withBuild) {
      mkdirSync(join(dir, "dist"));
      writeFileSync(join(dir, "dist", "index.js"), "");
    }
    return spawnSync("sh", ["-c", command], { cwd: dir, stdio: "ignore" }).status ?? -1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("simulated publication", () => {
  const build = job(cd, "build");
  const deploy = job(cd, "deploy");
  const upload = steps(build).find((s) => s.uses?.startsWith("actions/upload-artifact@"));
  const download = steps(deploy).find((s) => s.uses?.startsWith("actions/download-artifact@"));
  const deploySteps = steps(deploy);
  const checkIndex = deploySteps.findIndex((s) => s.name === "Check build artifact");
  const publishIndex = deploySteps.findIndex((s) => s.name === "Deploy application");

  it("waits for the build job", () => {
    const needs = ([] as string[]).concat(deploy.needs ?? []);
    expect(needs).toContain("build");
  });

  it("uploads the built dist/ folder", () => {
    expect(upload?.with?.path).toBe("dist/");
  });

  it("downloads the same artifact the build uploaded", () => {
    expect(upload?.with?.name).toBeDefined();
    expect(download?.with?.name).toBe(upload?.with?.name);
  });

  it("checks the built library before the simulated step", () => {
    expect(checkIndex).toBeGreaterThan(deploySteps.indexOf(download as Step));
    expect(publishIndex).toBeGreaterThan(checkIndex);
  });

  it("stops when dist/index.js is missing from the artifact", () => {
    const command = deploySteps[checkIndex]?.run ?? "";
    expect(runCheck(command, false)).not.toBe(0);
  });

  it("goes on when dist/index.js is in the artifact", () => {
    const command = deploySteps[checkIndex]?.run ?? "";
    expect(runCheck(command, true)).toBe(0);
  });

  it("only simulates the publication", () => {
    const publish = deploySteps[publishIndex];
    expect(publish?.uses).toBeUndefined();
    expect(publish?.run).toMatch(/^echo "[^"]*simulated[^"]*"$/);
  });
});

function repoFiles(dir: string): string[] {
  const skip = new Set([".git", "node_modules", "dist"]);
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (skip.has(entry.name)) return [];
    const path = join(dir, entry.name);
    return entry.isDirectory() ? repoFiles(path) : [path];
  });
}

describe("discord notice", () => {
  const discordJobs = Object.values(ci.jobs ?? {}).filter((j) =>
    steps(j).some((s) => s.uses?.startsWith("Sniddl/discord-commits@")),
  );
  const discordStep = discordJobs.flatMap(steps).find((s) => s.uses?.startsWith("Sniddl/discord-commits@"));

  it("exists in the ci workflow", () => {
    expect(discordJobs).toHaveLength(1);
  });

  it("fires on push to main", () => {
    expect(ci.on?.push?.branches).toContain("main");
  });

  it("uses the secret webhook address", () => {
    expect(discordStep?.with?.webhook).toBe("${{ secrets.DISCORD_WEBHOOK }}");
  });

  it("never has a webhook address written in the repository", () => {
    const webhookUrl = /discord(?:app)?\.com\/api\/webhooks/i;
    const leaks = repoFiles(root).filter((file) => webhookUrl.test(readFileSync(file, "utf8")));
    expect(leaks).toEqual([]);
  });
});

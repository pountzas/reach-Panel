import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const yaml = readFileSync(join(__dirname, "security.yml"), "utf8");

function gitleaksJob(): string {
  const start = yaml.indexOf("  gitleaks:");
  const end = yaml.indexOf("\n  changes:");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return yaml.slice(start, end);
}

function step(job: string, name: string): string {
  const start = job.indexOf(`- name: ${name}`);
  expect(start, `step "${name}"`).toBeGreaterThanOrEqual(0);
  const next = job.indexOf("\n      - name:", start + 1);
  return job.slice(start, next === -1 ? undefined : next);
}

describe("security.yml gitleaks", () => {
  it("checks out full history so the PR commit range is available", () => {
    expect(gitleaksJob()).toMatch(/fetch-depth:\s*0/);
  });

  it("keeps the pinned gitleaks action for scheduled scans only", () => {
    const action = step(gitleaksJob(), "Run gitleaks (scheduled)");
    expect(action).toMatch(/gitleaks\/gitleaks-action@[0-9a-f]{40}/);
    expect(action).toMatch(/if:\s*github\.event_name != 'pull_request'/);
  });

  it("installs a pinned, checksum-verified gitleaks CLI for pull requests", () => {
    const install = step(gitleaksJob(), "Install gitleaks CLI");
    expect(install).toMatch(/if:\s*github\.event_name == 'pull_request'/);
    expect(install).toMatch(/GITLEAKS_VERSION:\s*"?\d+\.\d+\.\d+"?/);
    expect(install).toMatch(/GITLEAKS_SHA256:\s*"?[0-9a-f]{64}"?/);
    expect(install).toContain("sha256sum -c");
  });

  it("scans every commit in base.sha..head.sha, not the first 30 PR commits", () => {
    const scan = step(gitleaksJob(), "Scan pull request commits");
    expect(scan).toMatch(/if:\s*github\.event_name == 'pull_request'/);
    expect(scan).toContain("BASE_SHA: ${{ github.event.pull_request.base.sha }}");
    expect(scan).toContain("HEAD_SHA: ${{ github.event.pull_request.head.sha }}");
    expect(scan).toMatch(/gitleaks git\b/);
    expect(scan).toContain('--log-opts="${BASE_SHA}..${HEAD_SHA}"');
    expect(scan).not.toContain("--first-parent");
    expect(scan).not.toContain("github.event.pull_request.base.sha }}..");
  });
});
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const yaml = readFileSync(join(__dirname, "build.yml"), "utf8");
const releaseYaml = readFileSync(join(__dirname, "release.yml"), "utf8");

function rustToolchainPins(source: string): string[] {
  return [
    ...source.matchAll(
      /uses:\s*dtolnay\/rust-toolchain@[0-9a-f]{40}[\s\S]*?toolchain:\s*"([^"]+)"/g,
    ),
  ].map((match) => match[1]);
}

describe("build.yml PR checks", () => {
  it("runs typecheck, vitest, and test:blob on Windows for PRs to main and dev", () => {
    expect(yaml).toMatch(/branches:\s*\[[^\]]*\bmain\b[^\]]*\bdev\b/);
    expect(yaml).toMatch(/check:/);
    expect(yaml).toContain("runs-on: windows-latest");
    expect(yaml).toContain("npm run typecheck");
    expect(yaml).toContain("npm test");
    expect(yaml).toContain("npm run test:blob");
    expect(yaml).toContain("cargo check --locked --all-targets");
    expect(yaml).toContain("cargo test --locked");
  });

  it("uses Node 22 in every job", () => {
    const versions = [...yaml.matchAll(/^\s+node-version:\s*(\S+)\s*$/gm)].map(
      (match) => match[1],
    );
    expect(versions).toEqual(["22", "22"]);
  });

  it("pins the same Rust toolchain as release.yml", () => {
    const buildPins = rustToolchainPins(yaml);
    const releasePins = rustToolchainPins(releaseYaml);
    expect(buildPins.length).toBe(2);
    expect(releasePins.length).toBeGreaterThanOrEqual(1);
    expect(new Set(buildPins)).toEqual(new Set(releasePins));
    expect(yaml).not.toMatch(/dtolnay\/rust-toolchain@stable/);
  });

  it("pins setup-deno and runs Edge Function check and tests in check", () => {
    expect(yaml).toMatch(/denoland\/setup-deno@[0-9a-f]{40}/);
    expect(yaml).toMatch(/deno-version:\s*["']2\./);
    expect(yaml).toContain(
      "deno check --config supabase/functions/deno.json supabase/functions/submit-diagnostics/handler.ts",
    );
    expect(yaml).toContain(
      "deno test --config supabase/functions/deno.json supabase/functions/",
    );
  });

  it("installs rustfmt and runs cargo fmt --check in the check job before Rust build", () => {
    const checkOnly = yaml.slice(0, yaml.indexOf("  build-windows:"));
    expect(checkOnly).toMatch(/components:\s*rustfmt/);
    const rustStepStart = checkOnly.indexOf("Rust check + tests");
    expect(rustStepStart).toBeGreaterThanOrEqual(0);
    const rustStepBlock = checkOnly.slice(rustStepStart, rustStepStart + 400);
    expect(rustStepBlock).toContain("working-directory: src-tauri");
    expect(rustStepBlock).toContain("cargo fmt --check");
    const fmtPos = rustStepBlock.indexOf("cargo fmt --check");
    const checkPos = rustStepBlock.indexOf("cargo check --locked --all-targets");
    expect(fmtPos).toBeGreaterThanOrEqual(0);
    expect(checkPos).toBeGreaterThan(fmtPos);
  });

  it("runs cargo fmt --check in its own step so PowerShell cannot swallow failures", () => {
    const checkOnly = yaml.slice(0, yaml.indexOf("  build-windows:"));
    expect(checkOnly).toMatch(
      /- name: Rust fmt\r?\n\s+working-directory: src-tauri\r?\n\s+run: cargo fmt --check\b/,
    );
    const rustCheckStart = checkOnly.indexOf("Rust check + tests");
    expect(rustCheckStart).toBeGreaterThanOrEqual(0);
    const rustCheckBlock = checkOnly.slice(rustCheckStart, rustCheckStart + 300);
    expect(rustCheckBlock).not.toContain("cargo fmt --check");
    expect(rustCheckBlock).toContain("cargo check --locked --all-targets");
    expect(rustCheckBlock).toContain("cargo test --locked");
    const fmtStepPos = checkOnly.search(/- name: Rust fmt\b/);
    expect(fmtStepPos).toBeGreaterThanOrEqual(0);
    expect(fmtStepPos).toBeLessThan(rustCheckStart);
  });
});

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
    expect(yaml).toContain("node scripts/check-tauri-versions.mjs");
    expect(yaml).toContain("npm test");
    expect(yaml).toContain("npm run test:blob");
    expect(yaml).toContain("cargo check --locked --all-targets");
    expect(yaml).toContain("cargo test --locked");
  });

  it("runs on pushes to dev so a bad combination of PRs turns dev red", () => {
    const push = /^ {2}push:\r?\n((?: {4}.*\r?\n?)+)/m.exec(yaml);
    expect(push?.[1]).toMatch(/branches:\s*\[[^\]]*\bdev\b/);
    expect(push?.[1]).not.toMatch(/\bmain\b/);
  });

  it("uses Node 22 in every job", () => {
    const setupNodeBlocks = yaml.split(
      /uses:\s*actions\/setup-node@[0-9a-f]{40}/,
    );
    const nodeSetupBlocks = setupNodeBlocks.slice(1);
    expect(nodeSetupBlocks.length).toBeGreaterThanOrEqual(3);
    for (const block of nodeSetupBlocks) {
      const versionLines = [
        ...block.matchAll(/^\s+node-version:\s*(\S+)\s*$/gm),
      ];
      expect(versionLines).toHaveLength(1);
      expect(versionLines[0]?.[1]).toBe("22");
    }
  });

  it("runs Expo Doctor and install --check for companion on ubuntu-latest", () => {
    const companionStart = yaml.indexOf("  check-companion:");
    expect(companionStart).toBeGreaterThanOrEqual(0);
    const companionBlock = yaml.slice(
      companionStart,
      yaml.indexOf("\n  check:", companionStart),
    );
    expect(companionBlock).toContain("runs-on: ubuntu-latest");
    expect(companionBlock).toContain(
      "cache-dependency-path: companion/package-lock.json",
    );
    expect(companionBlock).toMatch(
      /working-directory: companion\r?\n\s+run: npm ci\b/,
    );
    expect(companionBlock).toMatch(
      /working-directory: companion\r?\n\s+run: npx expo-doctor\b/,
    );
    expect(companionBlock).toMatch(
      /working-directory: companion\r?\n\s+run: npx expo install --check\b/,
    );
    expect(companionBlock).toMatch(
      /working-directory: companion\r?\n\s+run: npm run lint\b/,
    );
    expect(companionBlock).not.toMatch(/^\s+if:/m);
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
    expect(checkOnly).toMatch(/components:\s*rustfmt,\s*clippy/);
    const fmtStepPos = checkOnly.search(/- name: Rust fmt\b/);
    const rustCheckStart = checkOnly.indexOf("Rust check + tests");
    expect(fmtStepPos).toBeGreaterThanOrEqual(0);
    expect(rustCheckStart).toBeGreaterThan(fmtStepPos);
    expect(checkOnly).toContain("cargo fmt --check");
    expect(checkOnly).toContain("cargo clippy --locked --all-targets -- -D warnings");
    expect(checkOnly).toContain("tool: cargo-deny");
    expect(checkOnly).toContain("cargo deny --all-features check");
    expect(checkOnly).toContain("cargo check --locked --all-targets");
  });

  it("runs cargo fmt --check in its own step so PowerShell cannot swallow failures", () => {
    const checkOnly = yaml.slice(0, yaml.indexOf("  build-windows:"));
    expect(checkOnly).toMatch(
      /- name: Rust fmt\r?\n\s+working-directory: src-tauri\r?\n\s+run: cargo fmt --check\b/,
    );
    expect(checkOnly).toMatch(
      /- name: Rust clippy\r?\n\s+working-directory: src-tauri\r?\n\s+run: cargo clippy --locked --all-targets -- -D warnings\b/,
    );
    expect(checkOnly).toMatch(
      /- name: Cargo deny\r?\n\s+working-directory: src-tauri\r?\n\s+run: cargo deny --all-features check\b/,
    );
    const rustCheckStart = checkOnly.indexOf("Rust check + tests");
    expect(rustCheckStart).toBeGreaterThanOrEqual(0);
    const rustCheckBlock = checkOnly.slice(rustCheckStart, rustCheckStart + 300);
    expect(rustCheckBlock).not.toContain("cargo fmt --check");
    expect(rustCheckBlock).not.toContain("cargo clippy");
    expect(rustCheckBlock).toContain("cargo check --locked --all-targets");
    expect(rustCheckBlock).toContain("cargo test --locked");
    const fmtStepPos = checkOnly.search(/- name: Rust fmt\b/);
    const clippyStepPos = checkOnly.search(/- name: Rust clippy\b/);
    expect(fmtStepPos).toBeGreaterThanOrEqual(0);
    expect(clippyStepPos).toBeGreaterThan(fmtStepPos);
    expect(clippyStepPos).toBeLessThan(rustCheckStart);
    expect(fmtStepPos).toBeLessThan(rustCheckStart);
  });

  it("runs build-windows for promotions into main from dev or release/* heads", () => {
    const buildStart = yaml.indexOf("  build-windows:");
    expect(buildStart).toBeGreaterThanOrEqual(0);
    const ifLine =
      /^\s+if:\s*(.+)$/m.exec(yaml.slice(buildStart))?.[1] ?? "";
    expect(ifLine).toContain("github.base_ref == 'main'");
    expect(ifLine).toContain("github.head_ref == 'dev'");
    expect(ifLine).toContain("startsWith(github.head_ref, 'release/')");
    expect(ifLine).toMatch(
      /github\.base_ref == 'main' && \(github\.head_ref == 'dev' \|\| startsWith\(github\.head_ref, 'release\/'\)\)/,
    );
  });
});
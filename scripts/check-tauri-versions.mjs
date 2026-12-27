#!/usr/bin/env node
/**
 * Fail when @tauri-apps/api or @tauri-apps/cli is not on the same major/minor
 * as the pinned `tauri` crate. The Tauri CLI refuses to build in that case.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

export function majorMinor(version) {
  const match = /^(\d+)\.(\d+)\./.exec(version);
  if (!match) {
    throw new Error(`Unparseable version: ${version}`);
  }
  return `${match[1]}.${match[2]}`;
}

export function readPinnedTauriCrateVersion(cargoToml) {
  const match = cargoToml.match(
    /^tauri\s*=\s*\{[^}]*version\s*=\s*"=?(\d+\.\d+\.\d+)"/m,
  );
  if (!match) {
    throw new Error("Could not find pinned tauri crate version in Cargo.toml");
  }
  return match[1];
}

export function collectMismatches({ crateVersion, apiVersion, cliVersion }) {
  const crateMinor = majorMinor(crateVersion);
  const mismatches = [];
  if (majorMinor(apiVersion) !== crateMinor) {
    mismatches.push(`tauri (${crateVersion}) : @tauri-apps/api (${apiVersion})`);
  }
  if (majorMinor(cliVersion) !== crateMinor) {
    mismatches.push(`tauri (${crateVersion}) : @tauri-apps/cli (${cliVersion})`);
  }
  return mismatches;
}

function main() {
  const crateVersion = readPinnedTauriCrateVersion(
    readFileSync(join(repoRoot, "src-tauri", "Cargo.toml"), "utf8"),
  );
  const apiVersion = require("@tauri-apps/api/package.json").version;
  const cliVersion = require("@tauri-apps/cli/package.json").version;
  const mismatches = collectMismatches({
    crateVersion,
    apiVersion,
    cliVersion,
  });

  if (mismatches.length > 0) {
    console.error(
      "Found version mismatched Tauri packages. Make sure the NPM package and Rust crate versions are on the same major/minor releases:",
    );
    for (const line of mismatches) {
      console.error(line);
    }
    process.exit(1);
  }

  console.log(
    `Tauri versions aligned: crate ${crateVersion}, api ${apiVersion}, cli ${cliVersion}`,
  );
}

const isDirectRun =
  process.argv[1] &&
  fileURLToPath(import.meta.url) === join(process.argv[1]);

if (isDirectRun) {
  main();
}

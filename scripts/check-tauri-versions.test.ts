import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  collectMismatches,
  majorMinor,
  readPinnedTauriCrateVersion,
} from "./check-tauri-versions.mjs";

const require = createRequire(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("check-tauri-versions", () => {
  it("reads the exact tauri crate pin from Cargo.toml", () => {
    const cargoToml = readFileSync(
      join(repoRoot, "src-tauri", "Cargo.toml"),
      "utf8",
    );
    expect(readPinnedTauriCrateVersion(cargoToml)).toBe("2.12.5");
  });

  it("reports a mismatch when the JS package minor differs from the crate", () => {
    expect(
      collectMismatches({
        crateVersion: "2.12.5",
        apiVersion: "2.13.0",
        cliVersion: "2.12.6",
      }),
    ).toEqual(["tauri (2.12.5) : @tauri-apps/api (2.13.0)"]);
  });

  it("accepts matching major/minor versions with different patches", () => {
    expect(
      collectMismatches({
        crateVersion: "2.12.5",
        apiVersion: "2.12.5",
        cliVersion: "2.12.6",
      }),
    ).toEqual([]);
  });

  it("keeps installed Tauri JS packages on the same minor as the crate pin", () => {
    const crateVersion = readPinnedTauriCrateVersion(
      readFileSync(join(repoRoot, "src-tauri", "Cargo.toml"), "utf8"),
    );
    const apiVersion = require("@tauri-apps/api/package.json").version;
    const cliVersion = require("@tauri-apps/cli/package.json").version;
    expect(majorMinor(apiVersion)).toBe(majorMinor(crateVersion));
    expect(majorMinor(cliVersion)).toBe(majorMinor(crateVersion));
  });
});

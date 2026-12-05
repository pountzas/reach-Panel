// @ts-check
import {
  createBoundariesConfig,
  createReactAppConfig,
} from "@pountzas/eslint-config";

const appEntries = ["src/App.tsx", "src/main.tsx"];

/** Reach Panel paths outside the shared preset's default ignores. */
const REACH_PANEL_IGNORES = [
  "src-tauri/**",
  "companion/**",
  "wordpacks-dist/**",
  "updater/**",
  "spikes/**",
  "docs/**",
  "scripts/**",
  "*.config.js",
  "*.config.ts",
  "vitest.setup.ts",
];

/** @type {import('eslint-plugin-boundaries').Boundaries.Element[]} */
const boundaryElements = [
  { type: "components", pattern: "src/components" },
  { type: "hooks", pattern: "src/hooks" },
  { type: "lib", pattern: "src/lib" },
  { type: "stores", pattern: "src/stores" },
  { type: "i18n", pattern: "src/i18n" },
];

/** Entry files classified independently of folder elements (replaces mode: "file"). */
const boundaryFiles = appEntries.map((pattern) => ({
  pattern,
  category: "app",
}));

/**
 * Layering for `src/`: components and stores pull from hooks/lib/i18n; hooks from
 * lib/stores; lib stays free of UI layers. Components also use stores (Zustand).
 *
 * @type {import('eslint-plugin-boundaries').Boundaries.Policy[]}
 */
const boundaryPolicies = [
  { from: { file: { categories: "app" } }, allow: ["components", "hooks", "lib", "stores", "i18n"] },
  {
    from: "components",
    allow: ["hooks", "lib", "i18n", "stores", "components"],
  },
  { from: "stores", allow: ["hooks", "lib", "i18n", "stores"] },
  { from: "hooks", allow: ["lib", "stores", "hooks"] },
  { from: "lib", allow: ["lib"] },
  { from: "i18n", allow: ["i18n", "lib"] },
];

/** @type {import('eslint-plugin-boundaries').Boundaries.Policy[]} */
const boundaryEntryPoints = [
  { target: { file: { categories: "app" } }, allow: ["components", "hooks", "lib", "stores", "i18n"] },
  { target: "lib", allow: ["**"] },
  { target: "stores", allow: ["**"] },
  { target: "components", allow: ["**"] },
  { target: "hooks", allow: ["**"] },
  { target: "i18n", allow: ["**"] },
];

/**
 * Strict React + TypeScript linting for the main Vite app (`src/`).
 * Shared rules from `@pountzas/eslint-config`; local jsx-a11y warn overrides below.
 */
const boundariesBlock = createBoundariesConfig({
  files: "src/**/*.{ts,tsx}",
  elements: boundaryElements,
  policies: boundaryPolicies,
  entryPoints: boundaryEntryPoints,
});
boundariesBlock.settings = {
  ...boundariesBlock.settings,
  "boundaries/files": boundaryFiles,
};

export default [
  ...createReactAppConfig({
    tsconfigRootDir: import.meta.dirname,
    extraIgnores: REACH_PANEL_IGNORES,
  }),
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      // Touch-first UI: keep label / aria / focus from the strict a11y preset;
      // warn on static click handlers that the keyboard surface still needs.
      "jsx-a11y/click-events-have-key-events": "warn",
      "jsx-a11y/no-static-element-interactions": "warn",
    },
  },
  boundariesBlock,
];
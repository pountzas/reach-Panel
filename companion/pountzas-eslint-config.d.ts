declare module "@pountzas/eslint-config" {
  import type { Linter } from "eslint";

  export function createExpoAppConfig(options: {
    tsconfigRootDir: string;
    extraIgnores?: string[];
  }): Linter.Config[];
}
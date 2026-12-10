declare module "@pountzas/eslint-config" {
  export function createExpoAppConfig(options: {
    tsconfigRootDir: string;
    extraIgnores?: string[];
  }): import("eslint").Linter.Config[];
}
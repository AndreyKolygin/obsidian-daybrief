import tseslint from "typescript-eslint";
import obsidianmd from "eslint-plugin-obsidianmd";
import globals from "globals";
import { globalIgnores } from "eslint/config";

export default tseslint.config(
  {
    languageOptions: {
      globals: {
        ...globals.browser,
      },
      parserOptions: {
        projectService: {
          allowDefaultProject: [
            "tests/integration.cjs",
            "eslint.config.mjs",
            "manifest.json",
            "versions.json",
          ],
        },
        tsconfigRootDir: import.meta.dirname,
        extraFileExtensions: [".json"],
      },
    },
  },
  ...obsidianmd.configs.recommended,
  {
    files: ["tests/**/*.cjs"],
    languageOptions: { globals: globals.node, sourceType: "commonjs" },
    rules: {
      "no-undef": "error",
      "no-unused-vars": "error",
      "no-regex-spaces": "error",
      "no-useless-escape": "error",
    },
  },
  globalIgnores([
    "node_modules",
    "dist",
    "esbuild.config.mjs",
    "version-bump.mjs",
    "main.js",
  ]),
);

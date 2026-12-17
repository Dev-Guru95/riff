import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // An underscore prefix is how this codebase marks an argument that is
  // deliberately unused — a kept-for-a-reason seam such as the `_userId` on
  // isLessonUnlocked(). Honour that convention instead of flagging it.
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  // The Electron shell is CommonJS, by requirement: Electron's main process
  // loads it with `require`. eslint-config-next 16.4 started applying the
  // TypeScript no-require-imports rule to plain .js as well, which flagged the
  // only way that file can be written.
  {
    files: ["desktop/**/*.js", "desktop/**/*.cjs"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // The Expo app has its own toolchain and lint config.
    "mobile/**",
  ]),
]);

export default eslintConfig;

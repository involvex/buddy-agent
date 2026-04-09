// @ts-check
import tseslint from "typescript-eslint";

export default tseslint.config(
  // ─── Ignore generated / third-party files ─────────────────────────────────
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.wrangler/**",
      "**/*.d.ts",
    ],
  },

  // ─── TypeScript-aware rules for all .ts source files ──────────────────────
  {
    files: ["packages/*/src/**/*.ts"],
    extends: [
      ...tseslint.configs.recommendedTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // ── Type safety ──────────────────────────────────────────────────────
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unsafe-assignment": "error",
      "@typescript-eslint/no-unsafe-argument": "error",
      "@typescript-eslint/no-unsafe-call": "error",
      "@typescript-eslint/no-unsafe-member-access": "error",
      "@typescript-eslint/no-unsafe-return": "error",
      "@typescript-eslint/no-unnecessary-type-assertion": "error",
      "@typescript-eslint/no-non-null-assertion": "warn",

      // ── Async correctness ─────────────────────────────────────────────────
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",

      // ── Dead code ─────────────────────────────────────────────────────────
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],

      // ── Import consistency ────────────────────────────────────────────────
      // Project already uses `import type` consistently — enforce it
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],
      "@typescript-eslint/consistent-type-exports": "error",

      // ── Stylistic (matching observed codebase patterns) ───────────────────
      "@typescript-eslint/prefer-nullish-coalescing": [
        "error",
        { ignorePrimitives: { string: true } },
      ],
      "@typescript-eslint/prefer-optional-chain": "error",
      "@typescript-eslint/no-unnecessary-condition": "warn",

      // ── Console: project uses logger module — warn on raw console calls ──
      "no-console": ["warn", { allow: ["error", "warn"] }],

      // ── General correctness ───────────────────────────────────────────────
      "no-throw-literal": "off", // handled by TS version below
      "@typescript-eslint/only-throw-error": "error",

      // Allow short-circuit && / ?? patterns used for side effects
      // (e.g. `condition && this.doSomething()`)
      "@typescript-eslint/no-unused-expressions": [
        "error",
        { allowShortCircuit: true, allowTernary: true, allowTaggedTemplates: true },
      ],
      // NOTE: no-duplicate-imports disabled — it conflicts with the mandatory
      // `import type` / `import` split enforced by consistent-type-imports.
    },
  },
);

import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const DRIVER_MESSAGE =
  "Database drivers belong only in app/api/import/route.ts. A driver anywhere else means credentials are being handled in the wrong place.";

// esquery regex literals cannot contain a slash, so \x2F stands in for "/".
const DRIVER_SOURCE = "/^(pg|mysql2)($|\\x2F)/";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    ignores: ["app/api/import/route.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "pg", message: DRIVER_MESSAGE },
            { name: "mysql2", message: DRIVER_MESSAGE },
          ],
          patterns: [{ group: ["pg/*", "mysql2/*"], message: DRIVER_MESSAGE }],
        },
      ],
      // no-restricted-imports does not see import() or require().
      "no-restricted-syntax": [
        "error",
        {
          selector: `ImportExpression[source.value=${DRIVER_SOURCE}]`,
          message: DRIVER_MESSAGE,
        },
        {
          selector: `CallExpression[callee.name='require'][arguments.0.value=${DRIVER_SOURCE}]`,
          message: DRIVER_MESSAGE,
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Python environment for the evaluation harness:
    "harness/.venv/**",
  ]),
]);

export default eslintConfig;

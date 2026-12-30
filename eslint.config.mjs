import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const ENGINE_MESSAGE =
  "DuckDB belongs only in lib/duck. Everything else runs SQL through runGuarded, so every statement passes the guard.";

const ENGINE = {
  packages: ["@duckdb/duckdb-wasm"],
  source: "@duckdb\\x2Fduckdb-wasm",
  message: ENGINE_MESSAGE,
};

// esquery regex literals cannot contain a slash, so \x2F stands in for "/".
function restrictionRules(...groups) {
  return {
    "no-restricted-imports": [
      "error",
      {
        paths: groups.flatMap(({ packages, message }) => packages.map((name) => ({ name, message }))),
        patterns: groups.map(({ packages, message }) => ({
          group: packages.map((name) => `${name}/*`),
          message,
        })),
      },
    ],
    // no-restricted-imports does not see import() or require().
    "no-restricted-syntax": [
      "error",
      ...groups.flatMap(({ source, message }) => {
        const pattern = `/^(${source})($|\\x2F)/`;
        return [
          { selector: `ImportExpression[source.value=${pattern}]`, message },
          { selector: `CallExpression[callee.name='require'][arguments.0.value=${pattern}]`, message },
        ];
      }),
    ],
  };
}

const SOURCE_FILES = ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"];
const ENGINE_FILES = "lib/duck/**";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: SOURCE_FILES,
    ignores: [ENGINE_FILES],
    rules: restrictionRules(ENGINE),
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
    // The reference product's own files, downloaded for the comparison and never committed:
    "harness/reference/**",
    // Engine files copied from the installed package:
    "public/duckdb/**",
  ]),
]);

export default eslintConfig;

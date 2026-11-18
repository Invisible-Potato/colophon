import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const DRIVER_MESSAGE =
  "Database drivers belong only in app/api/import/route.ts. A driver anywhere else means credentials are being handled in the wrong place.";
const ENGINE_MESSAGE =
  "DuckDB belongs only in lib/duck. Everything else runs SQL through runGuarded, so every statement passes the guard.";

const DRIVERS = { packages: ["pg", "mysql2"], source: "pg|mysql2", message: DRIVER_MESSAGE };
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
const RELAY_ROUTE = "app/api/import/route.ts";
const ENGINE_FILES = "lib/duck/**";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: SOURCE_FILES,
    ignores: [RELAY_ROUTE, ENGINE_FILES],
    rules: restrictionRules(DRIVERS, ENGINE),
  },
  { files: [RELAY_ROUTE], rules: restrictionRules(ENGINE) },
  { files: [ENGINE_FILES], rules: restrictionRules(DRIVERS) },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Python environment for the evaluation harness:
    "harness/.venv/**",
    // Engine files copied from the installed package:
    "public/duckdb/**",
  ]),
]);

export default eslintConfig;

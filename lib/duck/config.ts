// Change these together with package.json, harness/pyproject.toml and public/duckdb-ext.
export const DUCKDB_PACKAGE_VERSION = "1.32.0";
export const DUCKDB_ENGINE_VERSION = "v1.4.3";

export const ENGINE_FILE_PATH = `/duckdb/${DUCKDB_PACKAGE_VERSION}`;
export const EXTENSION_REPOSITORY_PATH = "/duckdb-ext";

/** Must load before external access is locked. json powers the SQL guard. */
export const BROWSER_EXTENSIONS = ["json", "parquet"] as const;

/** The only place the locked-down engine may read registered browser files from. */
export const LOCAL_FILE_DIRECTORY = "colophon-files";

/** How results come back as Arrow. The browser and the Node engine both open with this, so tests and the
 * evaluation see the same cells a user sees. */
export const ENGINE_QUERY_CONFIG = { castDecimalToDouble: true, castTimestampToDate: true } as const;

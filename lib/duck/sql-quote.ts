function assertNoNul(value: string) {
  if (value.includes("\0")) throw new Error("SQL text cannot contain a NUL character.");
}

/** Makes text safe to place in SQL as a string value. */
export function quoteStringLiteral(value: string) {
  assertNoNul(value);
  return `'${value.replaceAll("'", "''")}'`;
}

/** Makes a table or column name safe to place in SQL. */
export function quoteIdentifier(name: string) {
  assertNoNul(name);
  if (!name) throw new Error("An SQL identifier cannot be empty.");
  return `"${name.replaceAll('"', '""')}"`;
}

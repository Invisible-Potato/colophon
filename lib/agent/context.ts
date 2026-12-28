import type { LoadedFile } from "../duck/session";
import { confirmedSemantics, unconfirmedColumns } from "./meanings";
import type { AskContext } from "./run";

/** Built from the loaded file. Only names, types, the confirmed key and confirmed meanings reach a request. */
export function contextFor(file: LoadedFile): AskContext {
  const names = file.columns.map(({ name }) => name);
  const second = file.second?.status === "ready" && file.second.key ? file.second : null;
  const fixesApplied = file.cleaning.fixes.filter((fix) => fix.state === "applied").length;
  return {
    tables: [
      { name: file.tableName, columns: file.columns.map(({ name, type }) => ({ name, type })) },
      ...(second ? [{ name: second.tableName, columns: second.columns.map(({ name, type }) => ({ name, type })) }] : []),
    ],
    join: second?.key ?? null,
    semantics: confirmedSemantics(file.meanings, names),
    profile: file.columns,
    fixes: file.cleaning.fixes,
    unconfirmed: unconfirmedColumns(file.meanings, names),
    joinStats: second?.stats ?? null,
    datasetHash: file.datasetHash,
    datasetOrigin: file.origin,
    recipeId: fixesApplied > 0 ? file.cleaning.recipeId : null,
    fixesApplied,
    sources: [
      { file: file.fileName, table: file.tableName, hash: file.datasetHash },
      ...(second ? [{ file: second.fileName, table: second.tableName, hash: second.datasetHash }] : []),
    ],
  };
}

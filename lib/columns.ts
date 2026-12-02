import type { ColumnMeta } from "./types";

/** What a column can do on the Dashboard, the Pivot page and in the starters, from its type and name. */
export const isNumberType = (type: string) =>
  /^(U?TINYINT|U?SMALLINT|U?INTEGER|U?BIGINT|U?HUGEINT|FLOAT|DOUBLE|DECIMAL)/i.test(type);
export const isTextType = (type: string) => /^VARCHAR/i.test(type);
export const isDateType = (type: string) => /^(DATE|TIMESTAMP)/i.test(type);
export const looksLikeId = (name: string) => /(^|_)(id|key|code|zip|postcode)$/i.test(name);
// A position on a map is a number, but averaging it answers nothing.
export const looksLikeCoordinate = (name: string) => /^(lat|latitude|lon|lng|long|longitude)$|_(lat|lon|lng)$/i.test(name);
// A date still stored as text is not a category, so it is not offered as a grouping.
export const looksLikeDate = (name: string) => /(^|_)(date|dt|day|month|year|time|timestamp)$|^(date|time)/i.test(name);

export type ColumnRoles = {
  /** Numbers worth averaging: not ids, not coordinates. */
  measures: string[];
  /** Text columns that make sensible groups: not dates stored as text, not one value, not thousands. */
  groups: string[];
  dates: string[];
  measure: string | null;
  group: string | null;
  date: string | null;
};

export function columnRoles(columns: readonly ColumnMeta[]): ColumnRoles {
  const measures = columns.filter(({ name, type }) => isNumberType(type) && !looksLikeId(name) && !looksLikeCoordinate(name)).map(({ name }) => name);
  const texts = columns.filter(({ name, type }) => isTextType(type) && !looksLikeDate(name));
  const sensible = texts.filter(({ distinct }) => distinct === null || (distinct >= 2 && distinct <= 200));
  const groups = (sensible.length > 0 ? sensible : texts).map(({ name }) => name);
  const dates = columns.filter(({ type }) => isDateType(type)).map(({ name }) => name);
  return {
    measures,
    groups,
    dates,
    measure: measures[0] ?? null,
    group: groups[0] ?? columns.find(({ type }) => isTextType(type))?.name ?? null,
    date: dates[0] ?? null,
  };
}

export const words = (name: string) => name.replace(/_+/g, " ").trim();

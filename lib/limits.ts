// Display only. The request handler keeps its own number (CLAUDE.md §9).
export const dailyQuestionCap = Number(process.env.NEXT_PUBLIC_DAILY_CAP ?? 25);

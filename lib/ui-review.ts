type Env = Readonly<Record<string, string | undefined>>;

// The component review page exists for development and browser tests, not for visitors.
export function isUiReviewEnabled(env: Env = process.env) {
  return env.NODE_ENV === "development" || env.COLOPHON_UI_REVIEW === "1";
}

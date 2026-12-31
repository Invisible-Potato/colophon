/**
 * The words on the picture that other sites show beside a link to Colophon. `scripts/share-picture.mjs` draws them,
 * and a test fails when the picture and public/results.json no longer say the same.
 *
 * No imports, so the script can load this file as it is.
 */
export type PublishedScore = {
  complete: boolean;
  split: string;
  accuracy: { n: number; passed: number; point: number | null; ci: readonly [number, number] | null };
};

/** The landing page's headline. */
export const PICTURE_HEADLINE = ["Ask your data.", "Get the receipts."] as const;

export function sharePictureText({ complete, split, accuracy }: PublishedScore) {
  const { n, passed, point, ci } = accuracy;
  if (!complete || split !== "test" || point === null || ci === null) {
    throw new Error("The picture shows the score of a complete held-out run, and public/results.json holds none.");
  }
  const whole = (share: number) => Math.round(share * 100);
  const score = `${passed} of ${n} test questions right`;
  const range = `${whole(point)}%, 95% interval ${whole(ci[0])} to ${whole(ci[1])}%`;
  return { score, range, alt: `Colophon. ${PICTURE_HEADLINE.join(" ")} ${score}: ${range}.` };
}

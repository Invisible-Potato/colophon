import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isUiReviewEnabled } from "@/lib/ui-review";
import { UiReview } from "./UiReview";

export const metadata: Metadata = { title: "UI review", robots: { index: false } };

export default function Page() {
  if (!isUiReviewEnabled()) notFound();
  return <UiReview />;
}

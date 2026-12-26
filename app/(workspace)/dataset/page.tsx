import type { Metadata } from "next";
import { LoadedSwitch } from "@/components/Screen/SampleState";
import { Empty } from "./Empty";
import { Real } from "./Real";

export const metadata: Metadata = { title: "Dataset" };

export default function Page() {
  return <LoadedSwitch empty={<Empty />} real={<Real />} realWhileLoading />;
}

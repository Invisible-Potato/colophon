import type { Metadata } from "next";
import { LoadedSwitch } from "@/components/Screen/SampleState";
import { Empty } from "./Empty";
import { Loaded } from "./Loaded";
import { Real } from "./Real";

export const metadata: Metadata = { title: "Dataset" };

export default function Page() {
  return <LoadedSwitch loaded={<Loaded />} empty={<Empty />} real={<Real />} realWhileLoading />;
}

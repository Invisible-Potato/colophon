import type { Metadata } from "next";
import { LoadedSwitch } from "@/components/Screen/SampleState";
import { Empty } from "./Empty";
import { Loaded } from "./Loaded";
import { Real } from "./Real";

export const metadata: Metadata = { title: "Pivot Tables" };

export default function Page() {
  return <LoadedSwitch loaded={<Loaded />} empty={<Empty />} real={<Real />} />;
}

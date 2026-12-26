import type { Metadata } from "next";
import { LoadedSwitch } from "@/components/Screen/SampleState";
import { Empty } from "./Empty";
import { Real } from "./Real";

export const metadata: Metadata = { title: "Pivot Tables" };

export default function Page() {
  return <LoadedSwitch empty={<Empty />} real={<Real />} />;
}

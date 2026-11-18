import type { Metadata } from "next";
import { LoadedSwitch } from "@/components/Screen/SampleState";
import { Empty } from "./Empty";
import { Loaded } from "./Loaded";

export const metadata: Metadata = { title: "Analyst" };

export default function Page() {
  return <LoadedSwitch loaded={<Loaded />} empty={<Empty />} />;
}

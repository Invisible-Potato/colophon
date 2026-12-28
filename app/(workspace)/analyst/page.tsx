import type { Metadata } from "next";
import { SharedLinkPanel } from "@/components/AnswerCard/SharedLinkPanel";
import { screenStack } from "@/components/Screen/parts";
import { LoadedSwitch } from "@/components/Screen/SampleState";
import { Empty } from "./Empty";
import { Real } from "./Real";

export const metadata: Metadata = { title: "Analyst" };

export default function Page() {
  return (
    <div className={screenStack}>
      <SharedLinkPanel />
      <LoadedSwitch empty={<Empty />} real={<Real />} />
    </div>
  );
}

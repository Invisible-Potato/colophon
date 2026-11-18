"use client";

import { useState, type ComponentProps } from "react";
import { Button } from "@/components/ui/Button";

type PendingButtonProps = Omit<ComponentProps<typeof Button>, "onClick" | "disabledReason"> & {
  note?: string;
  align?: "start" | "center" | "stretch";
};

const alignClass = { start: "items-start", center: "items-center", stretch: "items-stretch" };

/** Keeps the designed control, and says so plainly until its feature is connected. */
export function PendingButton({
  note = "Not connected yet. This arrives with the data engine.",
  align = "start",
  children,
  ...buttonProps
}: PendingButtonProps) {
  const [pressed, setPressed] = useState(false);

  return (
    <span className={`inline-flex flex-col gap-4 ${alignClass[align]}`}>
      <Button {...buttonProps} onClick={() => setPressed(true)}>
        {children}
      </Button>
      <span role="status" className="type-label font-normal text-ink-muted empty:hidden">
        {pressed && <span className="reveal block">{note}</span>}
      </span>
    </span>
  );
}

"use client";

import { useRef, useState, type ComponentProps, type DragEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { ACCEPTED_FILE_TYPES } from "@/lib/duck/load";
import { loadFile } from "@/lib/duck/session";

type FilePickerProps = Pick<ComponentProps<typeof Button>, "variant" | "size"> & {
  children: ReactNode;
  /** What happens to the chosen file. By default it replaces the loaded dataset. */
  onFile?: (file: File) => void;
  label?: string;
};

export function FilePicker({
  variant = "primary",
  size,
  children,
  onFile = (file) => void loadFile(file),
  label = "Choose a data file",
}: FilePickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant={variant} size={size} onClick={() => inputRef.current?.click()}>
        {children}
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_FILE_TYPES}
        aria-label={label}
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
    </>
  );
}

export function DropArea({ className, children }: { className: string; children: ReactNode }) {
  const [active, setActive] = useState(false);

  const stop = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div
      data-dragging={active || undefined}
      className={`${className} transition-colors duration-(--motion-fast) data-dragging:bg-accent-wash-soft`}
      onDragEnter={(event) => {
        stop(event);
        setActive(true);
      }}
      onDragOver={stop}
      onDragLeave={(event) => {
        stop(event);
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setActive(false);
      }}
      onDrop={(event) => {
        stop(event);
        setActive(false);
        const file = event.dataTransfer.files[0];
        if (file) void loadFile(file);
      }}
    >
      {children}
    </div>
  );
}

import type { ReactNode } from "react";
import type { NavIcon as NavIconName } from "@/lib/nav";

const paths: Record<NavIconName, ReactNode> = {
  dataset: (
    <>
      <ellipse cx="8" cy="3.6" rx="5.4" ry="2.1" />
      <path d="M2.6 3.6v8.8c0 1.16 2.42 2.1 5.4 2.1s5.4-.94 5.4-2.1V3.6M2.6 8c0 1.16 2.42 2.1 5.4 2.1s5.4-.94 5.4-2.1" />
    </>
  ),
  analyst: (
    <path
      d="M13.4 10.2c0 .72-.6 1.3-1.34 1.3H5.4L2.6 14V4.2c0-.72.6-1.3 1.34-1.3h8.12c.74 0 1.34.58 1.34 1.3v6z"
      strokeLinejoin="round"
    />
  ),
  dashboard: (
    <>
      <rect x="2.4" y="2.4" width="4.6" height="4.6" />
      <rect x="9" y="2.4" width="4.6" height="4.6" />
      <rect x="2.4" y="9" width="4.6" height="4.6" />
      <rect x="9" y="9" width="4.6" height="4.6" />
    </>
  ),
  reports: (
    <>
      <path d="M4 2.4h5.6L12.4 5v8.6H4V2.4z" strokeLinejoin="round" />
      <path d="M6 8h4.4M6 10.6h4.4" strokeLinecap="round" />
    </>
  ),
  pivot: (
    <>
      <rect x="2.4" y="2.4" width="11.2" height="11.2" />
      <path d="M2.4 6.2h11.2M6.2 2.4v11.2" />
    </>
  ),
  sql: (
    <path
      d="M6.2 4.6 3 8l3.2 3.4M9.8 4.6 13 8l-3.2 3.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  ocr: (
    <path
      d="M2.4 5.4V2.4h3M10.6 2.4h3v3M13.6 10.6v3h-3M5.4 13.6h-3v-3M5 8h6"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  sources: (
    <path
      d="M6 2.4v3M10 2.4v3M4.4 5.4h7.2v2.4a3.6 3.6 0 0 1-7.2 0V5.4zM8 11.4v2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  settings: (
    <>
      <circle cx="8" cy="8" r="2.1" />
      <path
        d="M8 1.8v1.6M8 12.6v1.6M14.2 8h-1.6M3.4 8H1.8M12.4 3.6l-1.1 1.1M4.7 11.3l-1.1 1.1M12.4 12.4l-1.1-1.1M4.7 4.7 3.6 3.6"
        strokeLinecap="round"
      />
    </>
  ),
};

export function NavIcon({
  name,
  className,
  size = 16,
}: {
  name: NavIconName;
  className?: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      aria-hidden="true"
      className={className}
    >
      {paths[name]}
    </svg>
  );
}

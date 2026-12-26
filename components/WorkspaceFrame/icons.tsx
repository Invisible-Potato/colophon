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

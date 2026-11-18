export type NavIcon =
  | "dataset"
  | "analyst"
  | "dashboard"
  | "reports"
  | "pivot"
  | "sql"
  | "ocr"
  | "sources"
  | "settings";

export type NavItem = { href: string; label: string; icon: NavIcon };

export const analysisNav: readonly NavItem[] = [
  { href: "/dataset", label: "Dataset", icon: "dataset" },
  { href: "/analyst", label: "Analyst", icon: "analyst" },
  { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
  { href: "/reports", label: "Reports", icon: "reports" },
];

export const toolsNav: readonly NavItem[] = [
  { href: "/pivot", label: "Pivot Tables", icon: "pivot" },
  { href: "/sql", label: "SQL Lab", icon: "sql" },
  { href: "/ocr", label: "OCR Center", icon: "ocr" },
  { href: "/sources", label: "Data Sources", icon: "sources" },
];

export const settingsNav: NavItem = { href: "/settings", label: "Settings", icon: "settings" };

export function isCurrentRoute(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

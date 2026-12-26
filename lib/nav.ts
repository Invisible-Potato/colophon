export type NavIcon = "dataset" | "analyst" | "dashboard" | "pivot" | "sql";

export type NavItem = { href: string; label: string; icon: NavIcon };

export const analysisNav: readonly NavItem[] = [
  { href: "/dataset", label: "Dataset", icon: "dataset" },
  { href: "/analyst", label: "Analyst", icon: "analyst" },
  { href: "/dashboard", label: "Dashboard", icon: "dashboard" },
];

export const toolsNav: readonly NavItem[] = [
  { href: "/pivot", label: "Pivot Tables", icon: "pivot" },
  { href: "/sql", label: "SQL Lab", icon: "sql" },
];

export function isCurrentRoute(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

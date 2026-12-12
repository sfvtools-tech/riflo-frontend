import { isId } from "../shared/lib/validate.ts";

export type Route =
  | "signin"
  | "projects"
  | "project-settings"
  | "project"
  | "usage"
  | "settings"
  | "brand"
  | "connections"
  | "missing";

export function readLocation(url: URL): { route: Route; projectId?: string } {
  const path = url.pathname.replace(/\/$/, "") || "/";
  if (path === "/" || path === "/signin") return { route: "signin" };
  if (path === "/projects") return { route: "projects" };
  if (path === "/usage") return { route: "usage" };
  if (path === "/settings/brand") return { route: "brand" };
  if (path === "/settings") return { route: "settings" };
  if (path === "/connections") return { route: "connections" };
  const projectMatch = /^\/projects\/([^/]+)(\/settings)?$/.exec(path);
  if (projectMatch && isId(projectMatch[1])) {
    return {
      route: projectMatch[2] ? "project-settings" : "project",
      projectId: projectMatch[1],
    };
  }
  return { route: "missing" };
}

export function readReturnPath(url: URL): string | null {
  const next = url.searchParams.get("next");
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) {
    return null;
  }
  try {
    const target = new URL(next, url.origin);
    if (target.origin !== url.origin) return null;
    const { route } = readLocation(target);
    if (route === "signin" || route === "missing") return null;
    return target.pathname;
  } catch {
    return null;
  }
}

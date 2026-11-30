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

export function readLocation(url: URL): { route: Route } {
  const path = url.pathname.replace(/\/$/, "") || "/";
  const route: Route =
    path === "/" || path === "/signin"
      ? "signin"
      : path === "/projects"
        ? "projects"
        : /^\/projects\/[^/]+\/settings$/.test(path)
          ? "project-settings"
        : /^\/projects\/[^/]+$/.test(path)
          ? "project"
          : path === "/usage"
            ? "usage"
            : path === "/settings/brand"
              ? "brand"
              : path === "/settings"
              ? "settings"
              : path === "/connections"
              ? "connections"
              : "missing";
  return { route };
}

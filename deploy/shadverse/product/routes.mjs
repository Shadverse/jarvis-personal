// The browser and Persian Gate use the same allowlist for destinations.
export const routes = {
  main: { glyph: "home" },
  voice: { glyph: "audio" },
  business: { glyph: "workspace", signedIn: true },
  workspace: { glyph: "projects", tab: "projects", label: "projects" },
  history: { glyph: "chat", tab: "history" },
  files: { glyph: "documents", tab: "files" },
  gallery: { glyph: "image", tab: "gallery" },
  memory: { glyph: "memory", tab: "memory" },
  skills: { glyph: "skills", tab: "skills", signedIn: true },
  vision: { glyph: "image", creator: true },
  research: { glyph: "research", creator: true },
  studio: { glyph: "studio", creator: true },
  meetings: { glyph: "video", meetings: true },
  plans: { glyph: "plans" },
  monitor: { glyph: "settings" },
  guide: { glyph: "documents", signedIn: true },
  admin: { glyph: "admin", admin: true },
};

export const navigationGroups = [
  ["main", "voice", "business", "workspace", "vision", "research", "studio", "meetings"],
  ["history", "files", "gallery", "memory", "skills", "plans", "monitor", "guide", "admin"],
];
const workspaceRoutes = Object.entries(routes).filter(([, route]) => route.tab);
export const routeFor = (page, tab) => page === "workspace"
  ? workspaceRoutes.find(([, route]) => route.tab === tab)?.[0] ?? "workspace"
  : page;
export const routeAction = (id) => routes[id]?.tab && id !== "workspace" ? "tab-" + routes[id].tab : id;
export const workspaceTab = (action) => workspaceRoutes.find(([, route]) => action === "tab-" + route.tab)?.[1].tab;
export const knownRoute = (id) => typeof id === "string" && Object.hasOwn(routes, id);
export function canOpenRoute(id, user, review = false) {
  if (!knownRoute(id)) return false;
  const route = routes[id];
  if (route.creator) return !review && user?.role === "creator";
  if (route.admin) return review || Boolean(user?.sessionAdmin);
  if (route.meetings) return !review && Boolean(user?.role === "creator" || user?.customer ||
    (user?.entitlement ?? user?.membership)?.limits?.meetings);
  return !route.signedIn || (!review && Boolean(user));
}

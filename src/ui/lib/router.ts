import { useSyncExternalStore } from "react";

/**
 * Tiny history router. Routes:
 *   /                                   new chat
 *   /c/:id                              a saved conversation (stored in this browser)
 *   /explore/:tab?state=OH&maxTuition=  Instant Explorer with filters in the query
 * Any route can carry ?record=U206084 (or O:<id>) to open a source record, and the
 * home route accepts ?ask=... to start a chat with that question.
 */
export type ExploreTab = "universities" | "scholarships" | "internships" | "research";
export const EXPLORE_TABS: ExploreTab[] = ["universities", "scholarships", "internships", "research"];

export type Route =
  | { view: "chat"; conversation: string | null }
  | { view: "explore"; tab: ExploreTab };

export interface Location {
  route: Route;
  params: URLSearchParams;
  /** path + search relative to the app base, e.g. "/explore/universities?state=OH" */
  href: string;
}

const BASE = (import.meta.env.BASE_URL ?? "/").replace(/\/$/, "");
const CHANGE = "oa:navigate";

export function parse(pathname: string, search: string): Location {
  const path = (BASE && pathname.startsWith(BASE) ? pathname.slice(BASE.length) : pathname) || "/";
  const params = new URLSearchParams(search);
  const parts = path.split("/").filter(Boolean);
  let route: Route = { view: "chat", conversation: null };
  if (parts[0] === "c" && parts[1]) route = { view: "chat", conversation: decodeURIComponent(parts[1]) };
  else if (parts[0] === "explore") {
    const tab = (EXPLORE_TABS as string[]).includes(parts[1] ?? "") ? (parts[1] as ExploreTab) : "universities";
    route = { view: "explore", tab };
  }
  const qs = params.toString();
  return { route, params, href: `${path}${qs ? `?${qs}` : ""}` };
}

export function pathFor(route: Route): string {
  if (route.view === "explore") return `/explore/${route.tab}`;
  return route.conversation ? `/c/${encodeURIComponent(route.conversation)}` : "/";
}

export function navigate(to: string, opts: { replace?: boolean } = {}) {
  const url = `${BASE}${to.startsWith("/") ? to : `/${to}`}`;
  if (url === `${window.location.pathname}${window.location.search}`) return;
  if (opts.replace) window.history.replaceState(null, "", url);
  else window.history.pushState(null, "", url);
  window.dispatchEvent(new Event(CHANGE));
}

/** Replace one or more query params on the current URL (null/"" removes). */
export function setParams(update: Record<string, string | null | undefined>, opts: { replace?: boolean } = { replace: true }) {
  const cur = parse(window.location.pathname, window.location.search);
  const p = new URLSearchParams(cur.params);
  for (const [k, v] of Object.entries(update)) {
    if (v === null || v === undefined || v === "") p.delete(k);
    else p.set(k, v);
  }
  const qs = p.toString();
  navigate(`${pathFor(cur.route)}${qs ? `?${qs}` : ""}`, opts);
}

function subscribe(cb: () => void) {
  window.addEventListener("popstate", cb);
  window.addEventListener(CHANGE, cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener(CHANGE, cb);
  };
}

const snapshot = () => `${window.location.pathname}${window.location.search}`;

export function useLocation(): Location {
  const key = useSyncExternalStore(subscribe, snapshot, () => "/");
  const i = key.indexOf("?");
  return parse(i < 0 ? key : key.slice(0, i), i < 0 ? "" : key.slice(i));
}

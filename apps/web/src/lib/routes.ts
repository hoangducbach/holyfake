/**
 * Where pages live. Two layouts, chosen at build time:
 *
 * - One host (local, default): the landing page at `/`, the app under `/app`, docs at `/docs`.
 * - Two hosts (`NEXT_PUBLIC_APP_URL` set, e.g. https://app.holyfake.live): the app is the root of
 *   its own host, and the landing page and docs stay on `NEXT_PUBLIC_SITE_URL`. `proxy.ts` maps
 *   the app host's paths onto the `/app` routes.
 *
 * Links are absolute in the two-host layout, so the same link works from either host; Next still
 * navigates in place when the link's host is the current one.
 */
function origin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

export const APP_ORIGIN = origin(process.env.NEXT_PUBLIC_APP_URL);
const SITE_ORIGIN = origin(process.env.NEXT_PUBLIC_SITE_URL);

/** A path inside the app as the browser shows it on the app's own host: "" is the markets list. */
export function appPath(path = ""): string {
  if (APP_ORIGIN) return path || "/";
  return `/app${path}`;
}

/** A link to a page of the app, from anywhere. */
export function appHref(path = ""): string {
  return APP_ORIGIN ? `${APP_ORIGIN}${appPath(path)}` : appPath(path);
}

/** A link to the landing page ("/") or the docs ("/docs"), from anywhere. */
export function siteHref(path = "/"): string {
  return APP_ORIGIN && SITE_ORIGIN ? `${SITE_ORIGIN}${path}` : path;
}

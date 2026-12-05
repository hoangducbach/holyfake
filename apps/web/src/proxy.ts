import { type NextRequest, NextResponse } from "next/server";

/**
 * Maps hosts to routes (see lib/routes.ts). With `NEXT_PUBLIC_APP_URL` set, the app's host serves
 * the `/app` routes from its root, and `/app…` on any host moves to the app's host. Links from
 * before the app had its own place (`/markets/…`, `/positions`) keep working in both layouts.
 */
const appUrl = process.env.NEXT_PUBLIC_APP_URL || null;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || null;
const appHost = appUrl ? new URL(appUrl).host : null;

const isAppRoute = (p: string) => p === "/app" || p.startsWith("/app/");
const isOldAppLink = (p: string) => p.startsWith("/markets/") || p === "/positions";
const isSitePage = (p: string) => p === "/docs" || p.startsWith("/docs/");

export default function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (!appUrl || !appHost) {
    if (!isOldAppLink(pathname)) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = `/app${pathname}`;
    return NextResponse.redirect(url);
  }

  const toApp = (path: string) => NextResponse.redirect(new URL(`${path || "/"}${search}`, appUrl));

  if (request.headers.get("host") !== appHost) {
    if (isAppRoute(pathname)) return toApp(pathname.slice(4));
    if (isOldAppLink(pathname)) return toApp(pathname);
    return NextResponse.next();
  }

  if (isAppRoute(pathname)) return toApp(pathname.slice(4));
  if (isSitePage(pathname) && siteUrl) {
    return NextResponse.redirect(new URL(`${pathname}${search}`, siteUrl));
  }
  const url = request.nextUrl.clone();
  url.pathname = pathname === "/" ? "/app" : `/app${pathname}`;
  return NextResponse.rewrite(url);
}

/** Everything except Next's own files and the static files in public/. */
export const config = {
  matcher: ["/((?!_next/|brand/|landing/|favicon.ico).*)"],
};

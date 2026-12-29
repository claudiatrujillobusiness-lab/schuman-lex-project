import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, accessRequired, sameSecret, tokenFor } from "@/lib/access";

// Gate for the online workspace: every page, API route and action needs either
// the secret link (?key=…) once, which sets a 30-day cookie, or that cookie.
// Assets are excluded so the locked screen can still load its styles.
export function proxy(request: NextRequest) {
  if (!accessRequired()) return NextResponse.next();
  const key = process.env.ACCESS_KEY!;
  const url = request.nextUrl;

  // The scheduled sync endpoint must stay reachable behind the lock screen:
  // Vercel Cron cannot present the access cookie, it authenticates with
  // `Authorization: Bearer $CRON_SECRET` (timing-safe compared here). The
  // endpoint itself re-checks the same secret, so this only forwards callers
  // that already carry valid cron credentials.
  if (url.pathname === "/api/sync") {
    const cronSecret = process.env.CRON_SECRET;
    const given = request.headers.get("authorization") ?? "";
    if (cronSecret && sameSecret(given, `Bearer ${cronSecret}`)) return NextResponse.next();
  }

  const given = url.searchParams.get("key");
  if (given !== null && sameSecret(given, key)) {
    url.searchParams.delete("key");
    const res = NextResponse.redirect(url);
    res.cookies.set(ACCESS_COOKIE, tokenFor(key), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
    return res;
  }

  const cookie = request.cookies.get(ACCESS_COOKIE)?.value ?? "";
  if (sameSecret(cookie, tokenFor(key))) return NextResponse.next();

  return new NextResponse(
    `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Schuman Lex</title>
<body style="font-family:system-ui,sans-serif;background:#fbfbf9;color:#1c2533;display:grid;place-items:center;min-height:100vh;margin:0">
<main style="max-width:28rem;padding:2rem;text-align:center"><h1 style="font-family:Georgia,serif;color:#3070B2">Schuman Lex</h1>
<p>Cet espace de travail est privé. Ouvrez le lien qui vous a été envoyé pour continuer.</p></main></body></html>`,
    { status: 401, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

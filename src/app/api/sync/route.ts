import { can, currentUser } from "@/lib/session";
import { isPublicDemo } from "@/lib/mode";
import { runSync } from "@/lib/sync";

// Cron endpoint (Vercel Cron sends a GET with `Authorization: Bearer $CRON_SECRET`).
// A signed-in workspace user can also trigger it by hand from the admin page.
// Optional query parameters (authorized callers only):
//   ?import=URL1,URL2  – one-off backfill of specific official text URLs (max 10).
//   ?days=N            – temporary discovery look-back override in days (1-365).

export const maxDuration = 300;

async function handle(req: Request) {
  if (isPublicDemo()) {
    return Response.json({ error: "La synchronisation est désactivée sur la démonstration publique." }, { status: 403 });
  }
  const secret = process.env.CRON_SECRET;
  const authorized = Boolean(secret) && req.headers.get("authorization") === `Bearer ${secret}`;
  if (!authorized) {
    const user = await currentUser();
    if (!(can.importTexts(user.role) && user.role === "workspace")) {
      return Response.json({ error: "Accès non autorisé." }, { status: 401 });
    }
  }
  const url = new URL(req.url);
  const importParam = (url.searchParams.get("import") ?? "").trim();
  const backfillUrls = importParam ? importParam.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 10) : undefined;
  const daysRaw = Number(url.searchParams.get("days") ?? "");
  const lookbackDays = Number.isFinite(daysRaw) && daysRaw >= 1 && daysRaw <= 365 ? daysRaw : undefined;
  const result = await runSync("u-workspace", { backfillUrls, lookbackDays });
  return Response.json(result);
}

export const GET = handle;
export const POST = handle;

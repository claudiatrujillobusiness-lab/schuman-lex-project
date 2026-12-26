import { can, currentUser } from "@/lib/session";
import { isPublicDemo } from "@/lib/mode";
import { runSync } from "@/lib/sync";

// Cron endpoint (Vercel Cron sends a GET with `Authorization: Bearer $CRON_SECRET`).
// A signed-in workspace user can also trigger it by hand from the admin page.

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
  const result = await runSync("u-workspace");
  return Response.json(result);
}

export const GET = handle;
export const POST = handle;

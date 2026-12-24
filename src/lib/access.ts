import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { isPublicDemo } from "./mode";

// Secret-link access. The owner sets ACCESS_KEY (a long random string) in the
// hosting environment. Opening the site once with ?key=<ACCESS_KEY> sets a cookie
// holding a hash of the key (never the key itself). Without the cookie, nothing
// is shown. Public demo mode is open by design and skips this gate.

export const ACCESS_COOKIE = "sl_access";

export function accessRequired(): boolean {
  return !!process.env.ACCESS_KEY && !isPublicDemo();
}

export function tokenFor(key: string): string {
  return createHash("sha256").update(`schuman-lex-access:${key}`).digest("hex");
}

export function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Used by every data-changing action, in addition to the proxy gate. */
export async function assertAccess(): Promise<boolean> {
  if (!accessRequired()) return true;
  const c = (await cookies()).get(ACCESS_COOKIE)?.value ?? "";
  return sameSecret(c, tokenFor(process.env.ACCESS_KEY!));
}

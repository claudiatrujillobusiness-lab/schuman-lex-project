import "server-only";
import { isPublicDemo } from "./mode";

// No accounts. Access to the online workspace is controlled by the secret link
// (see proxy.ts). Everyone who has the link works as one shared workspace user.
// Public demo: every visitor is anonymous and read-only.

export type Role = "workspace" | "public";
export type User = { id: string; display_name: string; role: Role };

export const WORKSPACE_USER: User = { id: "u-workspace", display_name: "Schuman Lex workspace", role: "workspace" };
export const PUBLIC_VISITOR: User = { id: "public", display_name: "Public visitor", role: "public" };

export const can = {
  analyse: (r: Role) => r === "workspace",
  importTexts: (r: Role) => r === "workspace",
  review: (r: Role) => r === "workspace",
  /** Public visitors only see analyses a reviewer has approved. */
  seeDrafts: (r: Role) => r === "workspace",
};

export async function currentUser(): Promise<User> {
  return isPublicDemo() ? PUBLIC_VISITOR : WORKSPACE_USER;
}

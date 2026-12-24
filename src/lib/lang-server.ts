import "server-only";
import { DEFAULT_LANG, type Lang } from "./lang";

/** The interface language. The site is in French only. */
export async function currentLang(): Promise<Lang> {
  return DEFAULT_LANG;
}

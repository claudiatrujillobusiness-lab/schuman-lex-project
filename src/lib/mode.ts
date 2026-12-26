// Public demo mode: a read-only showcase built from a vetted snapshot.
// Set SCHUMAN_PUBLIC_DEMO=1 at build time AND at run time (e.g. on Vercel).
// In this mode: no imports, no analyses, no reviews, no role switching, no AI
// key needed, and only analyses a legal adviser approved are in the snapshot.

export function isPublicDemo(): boolean {
  return process.env.SCHUMAN_PUBLIC_DEMO === "1";
}

export const PUBLIC_DEMO_DB = "data/public/schuman-lex-public.db";

export const READ_ONLY_MESSAGE = "Ceci est une démonstration publique en lecture seule. Importer, analyser et relire sont désactivés.";

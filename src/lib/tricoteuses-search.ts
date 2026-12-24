import "server-only";
import { fetchBillDocuments, getJson, isBillDossier } from "@/lib/connectors/tricoteuses.mjs";

// Live search of Assemblée nationale bill dossiers (projets et propositions de loi), through the
// Tricoteuses Parlement API (Etalab 2.0). Read-only: nothing is stored or analysed until someone
// imports one of the listed texts.
// For now Senate data is fetched only when someone asks for a specific Senate text (import by
// senat.fr URL or Senate UID), so the search asks the API for Assemblée nationale material only.

export type BillDocument = {
  uid: string;
  chamber: "AN" | "SN";
  document_type: string | null;
  number: string | null;
  stage: string | null;
  deposited_on: string | null;
};

export type TricoteusesHit = {
  uid: string;
  chambre: string | null;
  numero: string | null;
  titre: string | null;
  statut: string | null;
  libelleProcedure: string | null;
  senatChemin: string | null;
  documents: BillDocument[];
};

const MAX_HITS = 10;

export async function searchTricoteuses(q: string): Promise<{ hits: TricoteusesHit[]; error: boolean }> {
  try {
    const body = (await getJson("/dossiers/json", {
      search: q,
      chambre: "AN",
      perPage: 30,
      select: ["uid", "chambre", "numero", "titre", "statut", "libelleProcedure", "senatChemin"],
    })) as { data: Omit<TricoteusesHit, "documents">[] };
    const bills = body.data.filter(isBillDossier).slice(0, MAX_HITS);
    // The texts of each dossier; a dossier whose texts cannot be listed is still shown.
    const documents = await Promise.all(
      bills.map((b) => (fetchBillDocuments(b.uid, { chambers: ["AN"] }) as Promise<BillDocument[]>).catch(() => [] as BillDocument[])),
    );
    return { hits: bills.map((b, i) => ({ ...b, documents: documents[i] })), error: false };
  } catch {
    return { hits: [], error: true };
  }
}

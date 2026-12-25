import { Suspense } from "react";
import { connection } from "next/server";
import { Loading, PageHeader, Card, CardHeader } from "@/components/ui";
import { LawsList, SearchBox, SearchResults } from "@/components/search-results";
import { ImportForm, PasteForm } from "@/components/forms";
import { currentLang } from "@/lib/lang-server";
import { t } from "@/lib/lang";
import { can, currentUser } from "@/lib/session";

export const metadata = { title: "Recherche" };

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <Suspense fallback={<Loading />}>
      <Results {...props} />
    </Suspense>
  );
}

async function Results({ searchParams }: PageProps<"/search">) {
  await connection();
  const lang = await currentLang();
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 200);
  return (
    <>
      <PageHeader eyebrow={t(lang, "Search")} title={t(lang, "Search topics and laws")}>
        {t(lang, "Search the texts in Schuman Lex and the bills of the Assemblée nationale. A search only finds texts. It does not run an analysis.")}
      </PageHeader>
      <SearchBox q={q} lang={lang} />
      <ImportSection lang={lang} />
      <SearchResults q={q} lang={lang} />
      {!q && <LawsList lang={lang} />}
    </>
  );
}

/** Import a text: the working tools, reachable from the search page. */
async function ImportSection({ lang }: { lang: Awaited<ReturnType<typeof currentLang>> }) {
  await connection();
  const user = await currentUser();
  if (!can.importTexts(user.role)) return null;
  return (
    <section id="import" className="mb-6 grid gap-6 xl:grid-cols-2">
      <Card><CardHeader title={t(lang, "Import an official text")} subtitle="Assemblée nationale · Sénat" /><div className="p-5"><ImportForm lang={lang} /></div></Card>
      <Card><CardHeader title={t(lang, "Paste a working text")} subtitle={t(lang, "For drafts not yet published; stored as non-official")} /><div className="p-5"><PasteForm lang={lang} /></div></Card>
    </section>
  );
}

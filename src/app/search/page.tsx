import { Suspense } from "react";
import { connection } from "next/server";
import { Loading, PageHeader } from "@/components/ui";
import { LawsList, SearchBox, SearchResults } from "@/components/search-results";
import { currentLang } from "@/lib/lang-server";
import { t } from "@/lib/lang";

export const metadata = { title: "Search" };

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
      <SearchResults q={q} lang={lang} />
      {!q && <LawsList lang={lang} />}
    </>
  );
}

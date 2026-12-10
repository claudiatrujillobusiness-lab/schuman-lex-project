import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Loading } from "@/components/ui";

// Case law now lives in the Constitutional reference page. Old links keep working.
export default function JurisprudenceRedirect(props: PageProps<"/jurisprudence">) {
  return (
    <Suspense fallback={<Loading />}>
      <Redirector {...props} />
    </Suspense>
  );
}

async function Redirector({ searchParams }: PageProps<"/jurisprudence">): Promise<null> {
  await connection();
  const sp = await searchParams;
  const d = typeof sp.d === "string" ? `&d=${encodeURIComponent(sp.d)}` : "";
  redirect(`/constitution?view=decisions${d}`);
  return null;
}

import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Loading } from "@/components/ui";

// The EU procedure check now lives on the dashboard. Old links keep working.
export default function EuCheckRedirect(props: PageProps<"/eu-check">) {
  return (
    <Suspense fallback={<Loading />}>
      <Redirector {...props} />
    </Suspense>
  );
}

async function Redirector(props: PageProps<"/eu-check">): Promise<null> {
  await connection();
  const sp = await props.searchParams;
  const q = new URLSearchParams();
  for (const k of ["ref", "error"] as const) {
    const v = sp[k];
    if (typeof v === "string") q.set(k, v);
  }
  redirect(`/${q.toString() ? `?${q}` : ""}#eu`);
  return null;
}

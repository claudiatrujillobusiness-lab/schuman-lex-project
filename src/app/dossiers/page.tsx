import { redirect } from "next/navigation";

// Legislative dossiers now live on the dashboard. Old links keep working.
export default function DossiersRedirect() {
  redirect("/#dossiers");
}

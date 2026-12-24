import { connection } from "next/server";
import { buildReport, csvEscape } from "@/lib/report";
import { can, currentUser } from "@/lib/session";
import { CLASSIFICATIONS, type Classification } from "@/lib/concepts";

export async function GET(_req: Request, ctx: RouteContext<"/api/reports/[id]/csv">) {
  await connection();
  const { id } = await ctx.params;
  const user = await currentUser();
  const r = await buildReport(Number(id), { approvedOnly: !can.seeDrafts(user.role) });
  if (!r) return new Response("Not found", { status: 404 });
  const header = ["document_uid", "version", "article", "analysis_id", "analysis_status", "overall_classification", "constitutional_reference", "finding_classification", "relationship", "principle", "verification", "decisions", "verified_quotations", "reasoning"];
  const lines = [header.join(",")];
  for (const { doc, version, provision, detail } of r.items) {
    const base = [doc.uid, `V${version.version_number}`, provision.label];
    const usable = detail?.findings.filter((f) => f.verification_status !== "failed") ?? [];
    if (!detail || usable.length === 0) {
      lines.push([...base, detail?.analysis.id ?? "", detail?.analysis.status ?? "not_analysed", detail?.analysis.overall_classification ?? "", "", "", "", "", "", "", "", ""].map(csvEscape).join(","));
      continue;
    }
    for (const f of usable) {
      lines.push([...base, detail.analysis.id, detail.analysis.status, CLASSIFICATIONS[detail.analysis.overall_classification as Classification]?.label,
        f.reference_label ?? f.reference_id, CLASSIFICATIONS[f.classification as Classification]?.label, f.relationship, f.principle, f.verification_status,
        f.decisions.join(" | "), f.evidence.filter((e) => e.verified).map((e) => `${e.source_id}: ${e.quotation}`).join(" | "), f.reasoning].map(csvEscape).join(","));
    }
  }
  return new Response("﻿" + lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="schuman-lex-${r.dossier.dossier_ref}-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
}

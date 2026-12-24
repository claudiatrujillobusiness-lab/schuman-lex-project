"use client";

import { useState } from "react";
import { LABEL, type Bill, type Rating, type SenateTrack } from "@/lib/monitor";


/** Tally and expandable bill cards (the constitutionality overview on the dashboard). */
export function MonitorList({ bills, senate }: { bills: Bill[]; senate: Record<string, SenateTrack> }) {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const shown = bills;

  const counts: Record<Rating, number> = { green: 0, yellow: 0, red: 0, grey: 0 };
  for (const b of bills) counts[b.rating]++;

  function toggle(id: string) {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  return (
    <>
      <p className="m-tally" aria-live="polite">
        {`${bills.length} bills · ${counts.red} red · ${counts.yellow} yellow · ${counts.green} green · ${counts.grey} not yet reviewed`}
      </p>

      <section aria-live="polite">
        {shown.length === 0 && <p className="m-empty">No bills match this filter.</p>}
        {shown.map((b) => {
          const open = openIds.has(b.id);
          return (
            <article key={b.id} className={`m-card${open ? " open" : ""}`}>
              <button type="button" className="m-card-head" aria-expanded={open} onClick={() => toggle(b.id)}>
                <span className={`m-light m-${b.rating}`} role="img" aria-label={`${LABEL[b.rating]} light`} />
                <span>
                  <span className="m-title">{b.title}</span><br />
                  <span className="m-meta">{`${b.stage} · ${b.stageDate} · ${b.chamber}`}</span>
                </span>
              </button>
              {open && (
                <div className="m-body">
                  <p>{b.summary}</p>
                  <h3>Constitutional check</h3>
                  <table>
                    <thead><tr><th>Provision</th><th>Light</th><th>Finding</th></tr></thead>
                    <tbody>
                      {b.constitutionalPoints.map((p) => (
                        <tr key={p.ref}>
                          <td>{p.ref}<br /><span className="m-meta">{p.topic}</span></td>
                          <td><span className={`m-pill m-${p.rating}`}>{LABEL[p.rating]}</span></td>
                          <td>{p.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {b.dossierUid && senate[b.dossierUid] && (
                    <>
                      <h3>Senate track (Tricoteuses)</h3>
                      <p className="m-meta">
                        {senate[b.dossierUid].senat_signet ? `Senate reference ${senate[b.dossierUid].senat_signet}` : "Senate reference not given"}
                      </p>
                      <ul>
                        {senate[b.dossierUid].steps.map((s, i) => (
                          <li key={`${s.uid}-${i}`}>{s.date ?? "undated"} · {s.label}</li>
                        ))}
                      </ul>
                      {senate[b.dossierUid].senat_url && (
                        <p className="m-meta"><a href={senate[b.dossierUid].senat_url!} target="_blank" rel="noopener noreferrer">Senate dossier page ↗</a></p>
                      )}
                    </>
                  )}
                  <h3>EU cross-check</h3>
                  <table>
                    <thead><tr><th>EU instrument</th><th>Relation</th><th>Note</th></tr></thead>
                    <tbody>
                      {b.euLinks.length === 0 ? (
                        <tr><td colSpan={3} className="m-empty">No EU link identified.</td></tr>
                      ) : b.euLinks.map((e) => (
                        <tr key={e.instrument}>
                          <td>{e.instrument}<br /><span className="m-meta">{e.stage}</span></td>
                          <td>{e.relation}</td>
                          <td>{e.note}<br /><span className="m-meta">Verify at: {e.verifyAt}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <h3>Sources</h3>
                  <ul>
                    {b.sources.map((s) => (
                      <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a></li>
                    ))}
                  </ul>
                  <p className="m-meta">Last reviewed: {b.lastReviewed}</p>
                </div>
              )}
            </article>
          );
        })}
      </section>
    </>
  );
}

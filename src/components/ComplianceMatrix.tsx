import { ArrowUpRight } from "lucide-react";
import type { ReactElement } from "react";

import { UNSUPPORTED_CLAIM_LABEL } from "@/lib/lexforge-types";
import type { CitationRef, MatrixRow, MatrixRowKind } from "@/lib/lexforge-types";

interface ComplianceMatrixProps {
  readonly rows: ReadonlyArray<MatrixRow>;
  readonly onSelectCitation: (citation: CitationRef) => void;
}

function kindBadge(kind: MatrixRowKind): ReactElement {
  if (kind === "conflict") {
    return (
      <span className="inline-flex rounded-xs border border-conflict-border bg-conflict-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-conflict">
        Possible conflict
      </span>
    );
  }
  if (kind === "obligation") {
    return (
      <span className="inline-flex rounded-xs border border-obligation-border bg-obligation-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-obligation">
        Statutory obligation
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-xs border border-unsupported-border bg-unsupported-subtle px-2 py-0.5 font-mono text-[11px] font-medium text-unsupported">
      Unsupported
    </span>
  );
}

export function ComplianceMatrix({ rows, onSelectCitation }: ComplianceMatrixProps): ReactElement {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
          Obligations &amp; Possible Conflicts Matrix
        </h2>
        <p className="text-xs text-muted-foreground">
          Click any citation to jump to and highlight its verbatim source excerpt.
        </p>
      </div>

      <div className="overflow-x-auto rounded-md border border-border bg-card">
        <table className="w-full min-w-[600px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-elevated text-xs uppercase tracking-wider text-muted-foreground">
              <th className="w-36 px-4 py-2.5 font-medium">Status</th>
              <th className="w-[38%] px-4 py-2.5 font-medium">Legal Claim &amp; Feature Impact</th>
              <th className="px-4 py-2.5 font-medium">Supporting Excerpt (Exact Quote)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => {
              const isAffected = row.impact !== "none";
              return (
                <tr
                  key={row.id}
                  className={isAffected ? "amended-highlight align-top" : "align-top"}
                >
                  <td className="px-4 py-3.5">
                    <div className="flex flex-col items-start gap-1.5">
                      {kindBadge(row.kind)}
                      {isAffected ? (
                        <span className="inline-flex rounded-xs border border-amended-border bg-amended-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-amended">
                          {row.impact === "added" ? "New (amended)" : "Affected by amendment"}
                        </span>
                      ) : null}
                    </div>
                  </td>

                  <td className="px-4 py-3.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {row.topic}
                    </p>
                    <p className="mt-1 leading-snug text-foreground">{row.claim}</p>
                    {row.impactNote === undefined ? null : (
                      <p className="mt-1.5 text-xs font-medium text-amended">{row.impactNote}</p>
                    )}
                  </td>

                  <td className="px-4 py-3.5">
                    {row.citations.length === 0 ? (
                      <p className="font-mono text-xs text-unsupported">
                        {UNSUPPORTED_CLAIM_LABEL}
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {row.citations.map((citation) => (
                          <div
                            key={`${citation.sectionId}-${citation.exactQuote}`}
                            className="space-y-1"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                onSelectCitation(citation);
                              }}
                              className="citation-pill"
                            >
                              <span>
                                {citation.jurisdiction} · {citation.sectionNumber}
                              </span>
                              <ArrowUpRight className="size-3" />
                            </button>
                            <blockquote className="border-l-2 border-obligation-border pl-2.5 font-serif text-[13px] leading-relaxed text-foreground/90">
                              “{citation.exactQuote}”
                            </blockquote>
                          </div>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

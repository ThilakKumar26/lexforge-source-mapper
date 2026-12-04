import { ArrowUpRight, ShieldCheck } from "lucide-react";
import type { ReactElement } from "react";

import { UNSUPPORTED_CLAIM_LABEL } from "@/lib/lexforge-types";
import type { CitationRef, SpecItem, WorkaroundItem } from "@/lib/lexforge-types";

interface SpecPanelProps {
  readonly workarounds: ReadonlyArray<WorkaroundItem>;
  readonly spec: ReadonlyArray<SpecItem>;
  readonly onSelectCitation: (citation: CitationRef) => void;
}

function CitationLinks({
  citations,
  onSelectCitation,
}: {
  readonly citations: ReadonlyArray<CitationRef>;
  readonly onSelectCitation: (citation: CitationRef) => void;
}): ReactElement {
  if (citations.length === 0) {
    return <span className="font-mono text-xs text-unsupported">{UNSUPPORTED_CLAIM_LABEL}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {citations.map((citation) => (
        <button
          key={`${citation.sectionId}-${citation.exactQuote}`}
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
      ))}
    </div>
  );
}

export function SpecPanel({ workarounds, spec, onSelectCitation }: SpecPanelProps): ReactElement {
  const architectureItems = spec.filter((item) => item.layer === "architecture");
  const policyItems = spec.filter((item) => item.layer === "policy");

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
            Rights-Preserving Technical Workaround
          </h2>
          <p className="text-xs text-muted-foreground">
            Proposed technical solutions, not guaranteed legal compliance. Cited rights and
            deadlines must not be weakened.
          </p>
        </div>

        {workarounds.length === 0 ? (
          <p className="rounded-md border border-border bg-card p-4 font-mono text-xs text-unsupported">
            {UNSUPPORTED_CLAIM_LABEL}
          </p>
        ) : (
          <div className="space-y-3">
            {workarounds.map((item) => {
              const isAffected = item.impact !== "none";
              return (
                <article
                  key={item.id}
                  className={
                    isAffected
                      ? "amended-highlight space-y-2.5 rounded-md border p-4"
                      : "space-y-2.5 rounded-md border border-border bg-card p-4"
                  }
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
                    {isAffected ? (
                      <span className="rounded-xs border border-amended-border bg-amended-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-amended">
                        Affected by amendment
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm leading-relaxed text-foreground/90">{item.summary}</p>
                  <div className="flex items-start gap-2 rounded-xs border border-verified-border bg-verified-subtle px-3 py-2 text-xs text-verified">
                    <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
                    <span>{item.safeguardsNote}</span>
                  </div>
                  {item.impactNote === undefined ? null : (
                    <p className="text-xs font-medium text-amended">{item.impactNote}</p>
                  )}
                  <CitationLinks citations={item.citations} onSelectCitation={onSelectCitation} />
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
            Short Architecture &amp; Policy Spec
          </h2>
          <p className="text-xs text-muted-foreground">
            Proposed architecture and policy controls based on cited excerpts, not guaranteed legal
            compliance. Source gaps remain marked as not established.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-2.5 rounded-md border border-border bg-card p-4">
            <h3 className="border-b border-border pb-2 font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Proposed Architecture Controls
            </h3>
            {architectureItems.length === 0 ? (
              <p className="font-mono text-xs text-unsupported">{UNSUPPORTED_CLAIM_LABEL}</p>
            ) : (
              <ul className="space-y-3">
                {architectureItems.map((item) => {
                  const isAffected = item.impact !== "none";
                  return (
                    <li
                      key={item.id}
                      className={
                        isAffected
                          ? "amended-highlight space-y-1.5 rounded-xs border p-2.5"
                          : "space-y-1.5"
                      }
                    >
                      <p className="text-sm font-semibold text-foreground">{item.control}</p>
                      <p className="text-xs leading-relaxed text-foreground/85">
                        {item.requirement}
                      </p>
                      {item.impactNote === undefined ? null : (
                        <p className="text-[11px] font-medium text-amended">{item.impactNote}</p>
                      )}
                      <CitationLinks
                        citations={item.citations}
                        onSelectCitation={onSelectCitation}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="space-y-2.5 rounded-md border border-border bg-card p-4">
            <h3 className="border-b border-border pb-2 font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Proposed Policy Controls
            </h3>
            {policyItems.length === 0 ? (
              <p className="font-mono text-xs text-unsupported">{UNSUPPORTED_CLAIM_LABEL}</p>
            ) : (
              <ul className="space-y-3">
                {policyItems.map((item) => {
                  const isAffected = item.impact !== "none";
                  return (
                    <li
                      key={item.id}
                      className={
                        isAffected
                          ? "amended-highlight space-y-1.5 rounded-xs border p-2.5"
                          : "space-y-1.5"
                      }
                    >
                      <p className="text-sm font-semibold text-foreground">{item.control}</p>
                      <p className="text-xs leading-relaxed text-foreground/85">
                        {item.requirement}
                      </p>
                      {item.impactNote === undefined ? null : (
                        <p className="text-[11px] font-medium text-amended">{item.impactNote}</p>
                      )}
                      <CitationLinks
                        citations={item.citations}
                        onSelectCitation={onSelectCitation}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { RefreshCw, Scale } from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactElement } from "react";

import { ComplianceMatrix } from "@/components/ComplianceMatrix";
import { SpecPanel } from "@/components/SpecPanel";
import { StatutePanel } from "@/components/StatutePanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { runComplianceReview } from "@/lib/lexforge-engine";
import {
  STARTER_FEATURE,
  STARTER_SECTIONS,
  loadSavedWorkspace,
  saveWorkspace,
} from "@/lib/lexforge-sample";
import { LEGAL_DISCLAIMER } from "@/lib/lexforge-types";
import type {
  ActiveCitation,
  CitationRef,
  ComplianceReview,
  ProductFeature,
  StatuteSection,
} from "@/lib/lexforge-types";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "LexForge — Compliance-Engineering Feature Review" },
      {
        name: "description",
        content:
          "Review a product feature against pasted statute sections with verbatim citation links, conflict detection, and rights-preserving technical specs.",
      },
      { property: "og:title", content: "LexForge — Compliance-Engineering Feature Review" },
      {
        property: "og:description",
        content:
          "Review a product feature against pasted statute sections with verbatim citation links, conflict detection, and rights-preserving technical specs.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LexForgeWorkspace,
});

function LexForgeWorkspace(): ReactElement {
  const [feature, setFeature] = useState<ProductFeature>(STARTER_FEATURE);
  const [sections, setSections] = useState<ReadonlyArray<StatuteSection>>(STARTER_SECTIONS);
  const [review, setReview] = useState<ComplianceReview>(() =>
    runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []),
  );
  const [pendingAmendedIds, setPendingAmendedIds] = useState<ReadonlyArray<string>>([]);
  const [activeCitation, setActiveCitation] = useState<ActiveCitation | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  useEffect(() => {
    const saved = loadSavedWorkspace();
    if (saved !== null) {
      setFeature(saved.feature);
      setSections(saved.sections);
      setReview(runComplianceReview(saved.feature, saved.sections, null, []));
    }
  }, []);

  function handleFeatureChange(patch: Partial<ProductFeature>): void {
    const next: ProductFeature = {
      name: patch.name ?? feature.name,
      description: patch.description ?? feature.description,
    };
    setFeature(next);
    setIsDirty(true);
    saveWorkspace({ feature: next, sections });
  }

  function handleAddSection(jurisdiction: string, sectionNumber: string, exactText: string): void {
    const id = `sec-${Date.now()}-${sections.length + 1}`;
    const nextSections: ReadonlyArray<StatuteSection> = [
      ...sections,
      { id, jurisdiction, sectionNumber, exactText, amended: false, revision: 1 },
    ];
    setSections(nextSections);
    setIsDirty(true);
    saveWorkspace({ feature, sections: nextSections });
  }

  function handleAddAmendment(
    targetSectionId: string | null,
    jurisdiction: string,
    sectionNumber: string,
    exactText: string,
  ): void {
    let amendedId = `sec-amend-${Date.now()}`;
    let nextSections: ReadonlyArray<StatuteSection>;

    if (targetSectionId === null) {
      nextSections = [
        ...sections,
        { id: amendedId, jurisdiction, sectionNumber, exactText, amended: true, revision: 2 },
      ];
    } else {
      amendedId = targetSectionId;
      nextSections = sections.map((sec) => {
        if (sec.id !== targetSectionId) {
          return sec;
        }
        return {
          id: sec.id,
          jurisdiction,
          sectionNumber,
          exactText,
          amended: true,
          previousText: sec.exactText,
          revision: sec.revision + 1,
        };
      });
    }

    const combinedAmendedIds = Array.from(new Set([...pendingAmendedIds, amendedId]));
    setSections(nextSections);
    saveWorkspace({ feature, sections: nextSections });
    setReview((prev) => runComplianceReview(feature, nextSections, prev, combinedAmendedIds));
    setPendingAmendedIds([]);
    setIsDirty(false);
  }

  function handleRemoveSection(sectionId: string): void {
    const nextSections = sections.filter((sec) => sec.id !== sectionId);
    setSections(nextSections);
    setIsDirty(true);
    saveWorkspace({ feature, sections: nextSections });
  }

  function handleRunReview(): void {
    setReview((prev) => runComplianceReview(feature, sections, prev, pendingAmendedIds));
    setPendingAmendedIds([]);
    setIsDirty(false);
  }

  function handleSelectCitation(citation: CitationRef): void {
    setActiveCitation({ sectionId: citation.sectionId, quote: citation.exactQuote });
    const target = document.querySelector(`#statute-${citation.sectionId}`);
    if (target !== null) {
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  const obligationCount = review.matrix.filter((row) => row.kind === "obligation").length;
  const conflictCount = review.matrix.filter((row) => row.kind === "conflict").length;
  const unsupportedCount = review.matrix.filter((row) => row.kind === "unsupported").length;
  const affectedCount =
    review.matrix.filter((row) => row.impact !== "none").length +
    review.workarounds.filter((item) => item.impact !== "none").length +
    review.spec.filter((item) => item.impact !== "none").length;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div
        role="note"
        className="border-b border-border bg-disclaimer-bg px-4 py-2 text-center font-mono text-xs font-medium tracking-wide text-disclaimer-fg"
      >
        {LEGAL_DISCLAIMER}
      </div>

      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Scale className="size-5 text-primary" />
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-foreground">
              LexForge
            </h1>
            <span className="hidden border-l border-border pl-2.5 text-xs text-muted-foreground sm:inline">
              Regulatory review against pasted statutory text
            </span>
          </div>

          <Button type="button" onClick={handleRunReview}>
            <RefreshCw className="size-4" />
            {isDirty ? "Re-run review" : "Run review"}
          </Button>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-4 py-6 sm:px-6 lg:grid-cols-12">
        <aside className="space-y-6 lg:col-span-5">
          <section className="space-y-3 rounded-md border border-border bg-card p-4">
            <h2 className="font-serif text-xl font-semibold tracking-tight text-foreground">
              Product Feature
            </h2>
            <div className="space-y-1.5">
              <Label htmlFor="feature-name">Feature name</Label>
              <Input
                id="feature-name"
                value={feature.name}
                placeholder="Enter product feature name"
                onChange={(event) => {
                  handleFeatureChange({ name: event.target.value });
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="feature-description">Feature behavior &amp; data flows</Label>
              <Textarea
                id="feature-description"
                rows={5}
                value={feature.description}
                placeholder="Describe data storage, retention periods, deletion flows, consent, and region replication..."
                onChange={(event) => {
                  handleFeatureChange({ description: event.target.value });
                }}
              />
            </div>
          </section>

          <StatutePanel
            sections={sections}
            activeCitation={activeCitation}
            onAddSection={handleAddSection}
            onAddAmendment={handleAddAmendment}
            onRemoveSection={handleRemoveSection}
          />
        </aside>

        <div className="space-y-8 lg:col-span-7">
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-md border border-obligation-border bg-obligation-subtle px-3.5 py-2.5">
              <p className="font-mono text-[11px] uppercase text-obligation">Obligations</p>
              <p className="mt-0.5 font-serif text-2xl font-semibold text-foreground">
                {obligationCount}
              </p>
            </div>
            <div className="rounded-md border border-conflict-border bg-conflict-subtle px-3.5 py-2.5">
              <p className="font-mono text-[11px] uppercase text-conflict">Possible conflicts</p>
              <p className="mt-0.5 font-serif text-2xl font-semibold text-foreground">
                {conflictCount}
              </p>
            </div>
            <div className="rounded-md border border-unsupported-border bg-unsupported-subtle px-3.5 py-2.5">
              <p className="font-mono text-[11px] uppercase text-unsupported">Not established</p>
              <p className="mt-0.5 font-serif text-2xl font-semibold text-foreground">
                {unsupportedCount}
              </p>
            </div>
            <div
              className={
                affectedCount > 0
                  ? "amended-highlight rounded-md border px-3.5 py-2.5"
                  : "rounded-md border border-border bg-card px-3.5 py-2.5"
              }
            >
              <p className="font-mono text-[11px] uppercase text-amended">Amendment impacts</p>
              <p className="mt-0.5 font-serif text-2xl font-semibold text-foreground">
                {affectedCount}
              </p>
            </div>
          </section>

          {review.amendedSectionLabels.length > 0 ? (
            <div className="amended-highlight rounded-md border px-4 py-3 text-xs text-foreground">
              <span className="font-semibold text-amended">Amendment re-run #{review.runNumber}:</span>{" "}
              Highlighted {affectedCount} affected item(s) impacted by{" "}
              <span className="font-mono">{review.amendedSectionLabels.join(", ")}</span>.
            </div>
          ) : null}

          <ComplianceMatrix rows={review.matrix} onSelectCitation={handleSelectCitation} />

          <SpecPanel
            workarounds={review.workarounds}
            spec={review.spec}
            onSelectCitation={handleSelectCitation}
          />
        </div>
      </main>
    </div>
  );
}

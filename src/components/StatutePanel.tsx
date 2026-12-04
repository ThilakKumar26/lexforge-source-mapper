import { FilePlus2, GitCompareArrows, Trash2 } from "lucide-react";
import { useState } from "react";
import type { ReactElement, SyntheticEvent } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatSectionLabel } from "@/lib/lexforge-sample";
import type { ActiveCitation, StatuteSection } from "@/lib/lexforge-types";

interface StatutePanelProps {
  readonly sections: ReadonlyArray<StatuteSection>;
  readonly activeCitation: ActiveCitation | null;
  readonly onAddSection: (jurisdiction: string, sectionNumber: string, exactText: string) => void;
  readonly onAddAmendment: (
    targetSectionId: string | null,
    jurisdiction: string,
    sectionNumber: string,
    exactText: string,
  ) => void;
  readonly onRemoveSection: (sectionId: string) => void;
}

function renderHighlightedText(exactText: string, quote: string | null): ReactElement {
  if (quote === null || quote.length === 0) {
    return <span>{exactText}</span>;
  }
  const index = exactText.indexOf(quote);
  if (index === -1) {
    return <span>{exactText}</span>;
  }
  const before = exactText.slice(0, index);
  const match = exactText.slice(index, index + quote.length);
  const after = exactText.slice(index + quote.length);
  return (
    <span>
      {before}
      <mark className="rounded-xs bg-obligation-subtle px-0.5 text-obligation underline decoration-obligation-border underline-offset-2">
        {match}
      </mark>
      {after}
    </span>
  );
}

export function StatutePanel({
  sections,
  activeCitation,
  onAddSection,
  onAddAmendment,
  onRemoveSection,
}: StatutePanelProps): ReactElement {
  const [mode, setMode] = useState<"closed" | "paste" | "amend">("closed");
  const [targetId, setTargetId] = useState<string>("new");
  const [jurisdiction, setJurisdiction] = useState("");
  const [sectionNumber, setSectionNumber] = useState("");
  const [exactText, setExactText] = useState("");
  const [error, setError] = useState<string | null>(null);

  function resetForm(): void {
    setTargetId("new");
    setJurisdiction("");
    setSectionNumber("");
    setExactText("");
    setError(null);
  }

  function openMode(next: "paste" | "amend"): void {
    if (mode === next) {
      setMode("closed");
      resetForm();
      return;
    }
    resetForm();
    if (next === "amend" && sections.length > 0) {
      const first = sections[0];
      if (first !== undefined) {
        setTargetId(first.id);
        setJurisdiction(first.jurisdiction);
        setSectionNumber(first.sectionNumber);
        setExactText(first.exactText);
      }
    }
    setMode(next);
  }

  function handleTargetChange(nextId: string): void {
    setTargetId(nextId);
    setError(null);
    if (nextId === "new") {
      setJurisdiction("");
      setSectionNumber("");
      setExactText("");
      return;
    }
    const found = sections.find((sec) => sec.id === nextId);
    if (found !== undefined) {
      setJurisdiction(found.jurisdiction);
      setSectionNumber(found.sectionNumber);
      setExactText(found.exactText);
    }
  }

  function handleSubmit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const cleanJurisdiction = jurisdiction.trim();
    const cleanNumber = sectionNumber.trim();
    const cleanText = exactText.trim();

    if (cleanJurisdiction.length === 0 || cleanNumber.length === 0 || cleanText.length === 0) {
      setError("Enter jurisdiction, section number, and exact statutory text.");
      return;
    }

    if (mode === "amend") {
      const selected = targetId === "new" ? null : targetId;
      if (selected !== null) {
        const existing = sections.find((sec) => sec.id === selected);
        if (existing !== undefined && existing.exactText.trim() === cleanText) {
          setError("Edit the statutory text so the amended section differs from the current text.");
          return;
        }
      }
      onAddAmendment(selected, cleanJurisdiction, cleanNumber, cleanText);
    } else {
      onAddSection(cleanJurisdiction, cleanNumber, cleanText);
    }
    resetForm();
    setMode("closed");
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-serif text-xl font-semibold tracking-tight text-foreground">
            Pasted Statute Sections
          </h2>
          <p className="text-xs text-muted-foreground">
            Every legal claim links exclusively to verbatim text pasted below.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              openMode("paste");
            }}
          >
            <FilePlus2 className="size-3.5" />
            Paste section
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              openMode("amend");
            }}
          >
            <GitCompareArrows className="size-3.5" />
            Add amended section
          </Button>
        </div>
      </div>

      {mode === "closed" ? null : (
        <form
          onSubmit={handleSubmit}
          className={
            mode === "amend"
              ? "amended-highlight space-y-3 rounded-md border p-4"
              : "space-y-3 rounded-md border border-border bg-card p-4"
          }
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">
              {mode === "amend" ? "Add amended statute section" : "Paste statute section"}
            </p>
            <button
              type="button"
              onClick={() => {
                setMode("closed");
                resetForm();
              }}
              className="text-xs text-muted-foreground underline hover:text-foreground"
            >
              Cancel
            </button>
          </div>

          {mode === "amend" ? (
            <div className="space-y-1.5">
              <Label htmlFor="amend-target">Section to amend</Label>
              <select
                id="amend-target"
                value={targetId}
                onChange={(event) => {
                  handleTargetChange(event.target.value);
                }}
                className="flex h-9 w-full rounded-md border border-input bg-card px-3 py-1 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    Amend {formatSectionLabel(section)}
                  </option>
                ))}
                <option value="new">Add as new amended section</option>
              </select>
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="statute-jurisdiction">Jurisdiction</Label>
              <Input
                id="statute-jurisdiction"
                placeholder="e.g. EU GDPR"
                value={jurisdiction}
                onChange={(event) => {
                  setJurisdiction(event.target.value);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="statute-number">Section number</Label>
              <Input
                id="statute-number"
                placeholder="e.g. Art. 17(1)"
                value={sectionNumber}
                onChange={(event) => {
                  setSectionNumber(event.target.value);
                }}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="statute-text">Exact statutory text</Label>
            <Textarea
              id="statute-text"
              rows={4}
              placeholder="Paste exact wording from the statute or amendment..."
              value={exactText}
              onChange={(event) => {
                setExactText(event.target.value);
              }}
            />
          </div>

          {error === null ? null : <p className="text-xs font-medium text-conflict">{error}</p>}

          <div className="flex justify-end">
            <Button type="submit" size="sm">
              {mode === "amend" ? "Save amendment & re-run review" : "Add statute section"}
            </Button>
          </div>
        </form>
      )}

      {sections.length === 0 ? (
        <div className="rounded-md border border-dashed border-border bg-card p-5 text-sm text-muted-foreground">
          No statute sections pasted. Paste a section above to ground obligations and conflicts;
          unsupported claims will remain marked “Not established by provided sources.”
        </div>
      ) : (
        <div className="space-y-3">
          {sections.map((section) => {
            const isActive = activeCitation !== null && activeCitation.sectionId === section.id;
            const activeQuote = isActive ? activeCitation.quote : null;
            return (
              <article
                key={section.id}
                id={`statute-${section.id}`}
                className={
                  isActive
                    ? "citation-active-card rounded-md border bg-card p-3.5 transition-colors"
                    : section.amended
                      ? "amended-highlight rounded-md border p-3.5 transition-colors"
                      : "rounded-md border border-border bg-card p-3.5 transition-colors"
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-medium text-foreground">
                      {formatSectionLabel(section)}
                    </span>
                    {section.amended ? (
                      <span className="rounded-xs border border-amended-border bg-amended-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-amended">
                        Amended rev.{section.revision}
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onRemoveSection(section.id);
                    }}
                    aria-label={`Remove ${formatSectionLabel(section)}`}
                    className="rounded-xs p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-conflict"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>

                <blockquote className="mt-2 border-l-2 border-border pl-3 font-serif text-sm leading-relaxed text-foreground/90">
                  {renderHighlightedText(section.exactText, activeQuote)}
                </blockquote>

                {section.previousText === undefined ? null : (
                  <details className="mt-2 text-xs text-muted-foreground">
                    <summary className="cursor-pointer hover:text-foreground">
                      View superseded text
                    </summary>
                    <p className="mt-1 rounded-xs bg-muted/60 p-2 font-serif leading-relaxed line-through">
                      {section.previousText}
                    </p>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
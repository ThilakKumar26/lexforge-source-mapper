import { describe, expect, it } from "vitest";

import { runComplianceReview } from "@/lib/lexforge-engine";
import { STARTER_FEATURE, STARTER_SECTIONS } from "@/lib/lexforge-sample";
import { UNSUPPORTED_CLAIM_LABEL } from "@/lib/lexforge-types";
import type { StatuteSection } from "@/lib/lexforge-types";

describe("LexForge compliance review engine", () => {
  it("links every cited claim strictly to verbatim substrings of pasted statute text", () => {
    const review = runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []);
    const sectionById = new Map(STARTER_SECTIONS.map((sec) => [sec.id, sec]));

    const citedRows = review.matrix.filter((row) => row.kind !== "unsupported");
    expect(citedRows.length).toBeGreaterThan(0);

    for (const row of citedRows) {
      expect(row.citations.length).toBeGreaterThan(0);
      for (const citation of row.citations) {
        const source = sectionById.get(citation.sectionId);
        expect(source).toBeDefined();
        expect(source?.exactText.includes(citation.exactQuote)).toBe(true);
      }
    }
  });

  it("marks unsupported claims as Not established by provided sources without inventing citations", () => {
    const review = runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []);
    const unsupported = review.matrix.filter((row) => row.kind === "unsupported");

    expect(unsupported.length).toBeGreaterThan(0);
    for (const row of unsupported) {
      expect(row.claim).toBe(UNSUPPORTED_CLAIM_LABEL);
      expect(row.citations).toHaveLength(0);
    }

    const emptyReview = runComplianceReview(STARTER_FEATURE, [], null, []);
    expect(emptyReview.matrix.every((row) => row.kind === "unsupported")).toBe(true);
    expect(emptyReview.matrix.every((row) => row.claim === UNSUPPORTED_CLAIM_LABEL)).toBe(true);
    expect(emptyReview.workarounds).toHaveLength(0);
  });

  it("detects deadline and cross-statute conflicts and suggests rights-preserving workarounds", () => {
    const review = runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []);
    const conflicts = review.matrix.filter((row) => row.kind === "conflict");

    const deadlineConflict = conflicts.find((row) => row.topic === "Deletion deadline conflict");
    expect(deadlineConflict).toBeDefined();
    expect(deadlineConflict?.claim).toContain("60-day");
    expect(deadlineConflict?.claim).not.toContain("5 years");
    expect(conflicts.some((row) => row.topic === "Cross-statute erasure vs. retention")).toBe(true);

    expect(review.workarounds.length).toBeGreaterThan(0);
    for (const workaround of review.workarounds) {
      expect(workaround.citations.length).toBeGreaterThan(0);
      expect(workaround.safeguardsNote.toLowerCase()).toContain("preserves");
      expect(workaround.summary.toLowerCase()).not.toContain("waive");
      expect(workaround.summary.toLowerCase()).not.toContain("extend the statutory deadline");
    }
  });

  it("highlights affected matrix rows, workarounds, and spec items when re-run after an amendment", () => {
    const initial = runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []);
    const amendedSections: ReadonlyArray<StatuteSection> = STARTER_SECTIONS.map((sec) => {
      if (sec.id === "sec-eu-gdpr-17") {
        return {
          id: sec.id,
          jurisdiction: sec.jurisdiction,
          sectionNumber: sec.sectionNumber,
          exactText:
            "The controller shall erase personal data concerning the data subject without undue delay and no later than 15 days from receipt of the erasure request.",
          amended: true,
          previousText: sec.exactText,
          revision: 2,
        };
      }
      return sec;
    });

    const rerun = runComplianceReview(STARTER_FEATURE, amendedSections, initial, ["sec-eu-gdpr-17"]);

    expect(rerun.runNumber).toBe(2);
    expect(rerun.amendedSectionLabels).toContain("EU GDPR · Art. 17(1) & Art. 12(3)");

    const affectedMatrix = rerun.matrix.filter((row) => row.impact !== "none");
    const affectedWorkarounds = rerun.workarounds.filter((item) => item.impact !== "none");
    const affectedSpec = rerun.spec.filter((item) => item.impact !== "none");

    expect(affectedMatrix.length).toBeGreaterThan(0);
    expect(affectedWorkarounds.length).toBeGreaterThan(0);
    expect(affectedSpec.length).toBeGreaterThan(0);
    expect(affectedWorkarounds.some((item) => item.summary.includes("15 days"))).toBe(true);
  });
});
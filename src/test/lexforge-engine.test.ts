import { describe, expect, it } from "vitest";

import { runComplianceReview } from "@/lib/lexforge-engine";
import { extractClauses } from "@/lib/lexforge-parser";
import { STARTER_FEATURE, STARTER_SECTIONS } from "@/lib/lexforge-sample";
import { UNSUPPORTED_CLAIM_LABEL } from "@/lib/lexforge-types";
import type { StatuteSection } from "@/lib/lexforge-types";

describe("LexForge compliance review engine", () => {
  it("links every cited claim strictly to verbatim substrings of pasted statute text", () => {
    const review = runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []);
    const sectionById = new Map(STARTER_SECTIONS.map((sec) => [sec.id, sec]));

    const citedRows = review.matrix.filter((row) => row.kind !== "unsupported");
    expect(citedRows.length).toBeGreaterThan(0);

    const citedItems = [
      ...citedRows,
      ...review.workarounds,
      ...review.spec.filter((item) => item.citations.length > 0),
    ];
    for (const row of citedItems) {
      expect(row.citations.length).toBeGreaterThan(0);
      for (const citation of row.citations) {
        const source = sectionById.get(citation.sectionId);
        expect(source).toBeDefined();
        expect(source?.exactText.includes(citation.exactQuote)).toBe(true);
      }
    }
  });

  it("separates Article 17(1) erasure without undue delay from Article 12(3) one-month response timing", () => {
    const clauses = extractClauses(STARTER_SECTIONS).filter(
      (clause) => clause.section.id === "sec-eu-gdpr-17",
    );
    const erasure = clauses.filter((clause) => clause.domain === "erasure");
    const response = clauses.filter((clause) => clause.domain === "response");
    expect(erasure).toHaveLength(1);
    expect(erasure[0]?.isImmediate).toBe(true);
    expect(erasure[0]?.duration).toBeNull();
    expect(response).toHaveLength(1);
    expect(response[0]?.duration?.days).toBe(30);
    expect(response[0]?.exactQuote).toBe(
      "The controller shall provide information on action taken on a request within one month (30 days) of receipt of the request.",
    );
  });

  it("does not use the sample response period as a mandatory deletion deadline", () => {
    const review = runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []);
    const deletionConflicts = review.matrix.filter(
      (row) => row.topic === "Deletion deadline conflict",
    );
    expect(deletionConflicts).toHaveLength(1);
    expect(deletionConflicts[0]?.citations[0]?.sectionId).toBe("sec-ca-ccpa-1798");
    expect(deletionConflicts[0]?.claim).toContain("45 days");
    expect(
      review.matrix.some(
        (row) => row.topic === "Possible undue delay in erasure" && row.kind === "conflict",
      ),
    ).toBe(true);
    expect(
      review.matrix.some(
        (row) =>
          row.topic === "Request response & information on action taken" &&
          row.kind === "obligation",
      ),
    ).toBe(true);
    expect(
      review.matrix.some(
        (row) => row.id === "unsupported-response-workflow" && row.kind === "unsupported",
      ),
    ).toBe(true);
    expect(review.matrix.some((row) => row.topic === "Request response timing conflict")).toBe(
      false,
    );
    const erasureSpecs = review.spec.filter((item) => item.id.includes("erasure"));
    expect(erasureSpecs).toHaveLength(2);
    expect(erasureSpecs.every((item) => !item.requirement.includes("30 days"))).toBe(true);
    const responseSpec = review.spec.find((item) => item.id === "spec-arch-response-0");
    expect(responseSpec?.citations).toHaveLength(1);
    expect(responseSpec?.citations[0]?.exactQuote).toContain("provide information on action taken");
  });

  it("compares explicitly described response timing only against the response requirement", () => {
    const review = runComplianceReview(
      { name: "Request handling", description: "Respond to requests in 60-day batch jobs." },
      STARTER_SECTIONS,
      null,
      [],
    );
    const conflicts = review.matrix.filter((row) => row.kind === "conflict");
    const responseConflict = conflicts.find(
      (row) => row.topic === "Request response timing conflict",
    );
    expect(responseConflict?.citations[0]?.exactQuote).toContain(
      "provide information on action taken",
    );
    expect(conflicts.some((row) => row.topic === "Deletion deadline conflict")).toBe(false);
    expect(conflicts.some((row) => row.topic === "Possible undue delay in erasure")).toBe(false);
  });

  it("keeps a response timing feature gap distinct from source gaps while preserving the sourced response duty", () => {
    const review = runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []);
    const featureGap = review.spec.find(
      (item) => item.id === "spec-policy-gap-unsupported-response-workflow",
    );
    expect(featureGap).toMatchObject({ layer: "policy", gapKind: "feature" });
    expect(review.matrix.find((row) => row.id === "unsupported-response-workflow")).toMatchObject({
      gapKind: "feature",
    });
    const responseDuty = review.matrix.find(
      (row) =>
        row.kind === "obligation" &&
        row.citations.some(
          (citation) =>
            citation.exactQuote ===
            "The controller shall provide information on action taken on a request within one month (30 days) of receipt of the request.",
        ),
    );
    expect(responseDuty?.citations).toHaveLength(1);
    expect(featureGap?.citations).toEqual(responseDuty?.citations);
    const responsePolicy = review.spec.find((item) => item.id === "spec-policy-response-0");
    expect(responsePolicy?.citations).toEqual(responseDuty?.citations);
    const sourceGap = review.spec.find((item) => item.id === "spec-policy-gap-unsupported-consent");
    expect(sourceGap).toMatchObject({ gapKind: "source", citations: [] });

    const specifiedResponse = runComplianceReview(
      {
        ...STARTER_FEATURE,
        description: `${STARTER_FEATURE.description} Respond to requests within 20 days.`,
      },
      STARTER_SECTIONS,
      null,
      [],
    );
    expect(
      specifiedResponse.spec.some(
        (item) => item.id === "spec-policy-gap-unsupported-response-workflow",
      ),
    ).toBe(false);
    expect(
      specifiedResponse.spec.find((item) => item.id === "spec-policy-response-0")?.citations,
    ).toEqual(responseDuty?.citations);
  });

  it("deduplicates repeated excerpts and sources without losing exact source references", () => {
    const initial = runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []);
    const repeatedSections = STARTER_SECTIONS.flatMap((section) => [
      { ...section, exactText: `${section.exactText} ${section.exactText}` },
      { ...section, id: `${section.id}-duplicate` },
    ]);
    const repeated = runComplianceReview(STARTER_FEATURE, repeatedSections, null, []);
    expect(repeated.matrix).toEqual(initial.matrix);
    expect(repeated.workarounds).toEqual(initial.workarounds);
    expect(repeated.spec).toEqual(initial.spec);
    for (const item of [...repeated.matrix, ...repeated.workarounds, ...repeated.spec]) {
      const keys = item.citations.map((citation) =>
        JSON.stringify([citation.jurisdiction, citation.sectionNumber, citation.exactQuote]),
      );
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("does not turn descriptive keyword matches into statutory duties", () => {
    const sources: ReadonlyArray<StatuteSection> = [
      {
        id: "descriptive",
        jurisdiction: "Provided example",
        sectionNumber: "Context",
        exactText: "The analytics platform stores deletion request logs for 30 days.",
        amended: false,
        revision: 1,
      },
    ];
    const review = runComplianceReview(STARTER_FEATURE, sources, null, []);
    expect(review.matrix.every((row) => row.kind === "unsupported")).toBe(true);
    expect(review.workarounds).toHaveLength(0);
  });

  it("does not treat key destruction as an established legal fulfillment method", () => {
    const review = runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []);
    const erasureProposal = review.workarounds.find(
      (item) => item.id === "workaround-crypto-shred",
    );
    expect(erasureProposal?.summary).toContain("not established as legally sufficient");
    expect(erasureProposal?.safeguardsNote).toContain("not guaranteed legal compliance");
    expect(erasureProposal?.summary).not.toContain("key destruction satisfies deletion");
    expect(
      review.spec
        .filter((item) => item.layer === "architecture")
        .every((item) => item.requirement.startsWith("Proposed technical solution:")),
    ).toBe(true);
  });

  it("marks unsupported claims as Not established by provided sources without inventing citations", () => {
    const review = runComplianceReview(STARTER_FEATURE, STARTER_SECTIONS, null, []);
    const unsupported = review.matrix.filter(
      (row) => row.kind === "unsupported" && row.gapKind !== "feature",
    );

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

    const rerun = runComplianceReview(STARTER_FEATURE, amendedSections, initial, [
      "sec-eu-gdpr-17",
    ]);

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

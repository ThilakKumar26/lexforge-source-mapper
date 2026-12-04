export const UNSUPPORTED_CLAIM_LABEL = "Not established by provided sources.";

export const LEGAL_DISCLAIMER = "Compliance-engineering draft, not formal legal counsel.";

export interface ProductFeature {
  readonly name: string;
  readonly description: string;
}

export interface StatuteSection {
  readonly id: string;
  readonly jurisdiction: string;
  readonly sectionNumber: string;
  readonly exactText: string;
  readonly amended: boolean;
  readonly previousText?: string;
  readonly revision: number;
}

export interface CitationRef {
  readonly sectionId: string;
  readonly jurisdiction: string;
  readonly sectionNumber: string;
  readonly exactQuote: string;
}

export type MatrixRowKind = "obligation" | "conflict" | "unsupported";

export type ReviewGapKind = "feature" | "source";

export type AmendmentImpactKind = "none" | "added" | "changed";

export interface MatrixRow {
  readonly id: string;
  readonly topic: string;
  readonly kind: MatrixRowKind;
  readonly gapKind?: ReviewGapKind;
  readonly claim: string;
  readonly citations: ReadonlyArray<CitationRef>;
  readonly impact: AmendmentImpactKind;
  readonly impactNote?: string;
}

export interface WorkaroundItem {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly safeguardsNote: string;
  readonly citations: ReadonlyArray<CitationRef>;
  readonly impact: AmendmentImpactKind;
  readonly impactNote?: string;
}

export interface SpecItem {
  readonly id: string;
  readonly layer: "architecture" | "policy";
  readonly gapKind?: ReviewGapKind;
  readonly control: string;
  readonly requirement: string;
  readonly citations: ReadonlyArray<CitationRef>;
  readonly impact: AmendmentImpactKind;
  readonly impactNote?: string;
}

export interface ComplianceReview {
  readonly runNumber: number;
  readonly amendedSectionLabels: ReadonlyArray<string>;
  readonly matrix: ReadonlyArray<MatrixRow>;
  readonly workarounds: ReadonlyArray<WorkaroundItem>;
  readonly spec: ReadonlyArray<SpecItem>;
}

export interface ActiveCitation {
  readonly sectionId: string;
  readonly quote: string;
}

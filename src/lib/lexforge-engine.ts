import {
  analyzeFeature,
  domainLabel,
  extractClauses,
  findShortestDuration,
  toCitation,
} from "./lexforge-parser";
import type { ComplianceDomain, ExtractedClause, FeatureSignals } from "./lexforge-parser";
import { formatSectionLabel } from "./lexforge-sample";
import { UNSUPPORTED_CLAIM_LABEL } from "./lexforge-types";
import type {
  AmendmentImpactKind,
  CitationRef,
  ComplianceReview,
  MatrixRow,
  ProductFeature,
  SpecItem,
  StatuteSection,
  WorkaroundItem,
} from "./lexforge-types";

function dedupeCitations(citations: ReadonlyArray<CitationRef>): ReadonlyArray<CitationRef> {
  const seen = new Set<string>();
  const unique: Array<CitationRef> = [];
  for (const cite of citations) {
    const key = JSON.stringify([cite.jurisdiction, cite.sectionNumber, cite.exactQuote]);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(cite);
    }
  }
  return unique;
}

function formatObligationClaim(clause: ExtractedClause): string {
  const label = formatSectionLabel(clause.section);
  // Quote the duty rather than deriving extra conditions from domain keywords.
  return `${label} states: “${clause.exactQuote}”`;
}

function erasureTarget(clauses: ReadonlyArray<ExtractedClause>): string {
  const shortest = findShortestDuration(clauses);
  const hasUndueDelayDuty = clauses.some((clause) => clause.isImmediate);
  const explicitTarget =
    shortest === null ? null : `within ${shortest.raw} where that excerpt applies`;
  if (hasUndueDelayDuty) {
    return explicitTarget === null
      ? "without undue delay"
      : `without undue delay, and ${explicitTarget}`;
  }
  return explicitTarget ?? "according to the cited erasure terms";
}

function buildMatrixRows(
  clauses: ReadonlyArray<ExtractedClause>,
  signals: FeatureSignals,
  featureHasText: boolean,
): ReadonlyArray<MatrixRow> {
  const rows: Array<MatrixRow> = [];
  const byDomain = new Map<ComplianceDomain, Array<ExtractedClause>>();

  for (const clause of clauses) {
    const list = byDomain.get(clause.domain) ?? [];
    list.push(clause);
    byDomain.set(clause.domain, list);
  }

  const erasureClauses = byDomain.get("erasure") ?? [];
  const retentionClauses = byDomain.get("retention") ?? [];

  for (const [index, clause] of erasureClauses.entries()) {
    const featureDelay = signals.batchDelayDays;
    if (
      clause.duration !== null &&
      featureDelay !== null &&
      featureDelay.days > clause.duration.days
    ) {
      rows.push({
        id: `conflict-deadline-${clause.section.id}-${index}`,
        topic: "Deletion deadline conflict",
        kind: "conflict",
        claim: `Possible conflict: the described deletion timing (${featureDelay.raw}) exceeds the explicit ${clause.duration.raw} erasure timeframe in the pasted excerpt from ${formatSectionLabel(clause.section)}; applicability requires review.`,
        citations: [toCitation(clause)],
        impact: "none",
      });
    } else if (clause.isImmediate && featureDelay !== null) {
      rows.push({
        id: `conflict-undue-delay-${clause.section.id}-${index}`,
        topic: "Possible undue delay in erasure",
        kind: "conflict",
        claim: `Possible conflict: a ${featureDelay.raw} deletion batch may delay erasure required without undue delay by ${formatSectionLabel(clause.section)}. This excerpt does not establish a fixed numeric deletion deadline.`,
        citations: [toCitation(clause)],
        impact: "none",
      });
    } else if (signals.mentionsAppendOnly) {
      rows.push({
        id: `conflict-immutable-${clause.section.id}-${index}`,
        topic: "Immutable storage vs. erasure right",
        kind: "conflict",
        claim: `Possible conflict: append-only storage may obstruct the cited erasure duty in ${formatSectionLabel(clause.section)}; whether effective erasure is available is not established by the feature description.`,
        citations: [toCitation(clause)],
        impact: "none",
      });
    }
  }

  const responseClauses = byDomain.get("response") ?? [];
  for (const [index, clause] of responseClauses.entries()) {
    if (
      clause.duration !== null &&
      signals.responseDelayDays !== null &&
      signals.responseDelayDays.days > clause.duration.days
    ) {
      rows.push({
        id: `conflict-response-${clause.section.id}-${index}`,
        topic: "Request response timing conflict",
        kind: "conflict",
        claim: `Possible conflict: the described response timing (${signals.responseDelayDays.raw}) exceeds the cited ${clause.duration.raw} response period in ${formatSectionLabel(clause.section)}. This is a response requirement, not a deletion deadline.`,
        citations: [toCitation(clause)],
        impact: "none",
      });
    }
  }
  if (responseClauses.length > 0 && signals.responseDelayDays === null && featureHasText) {
    rows.push({
      id: "unsupported-response-workflow",
      topic: "Response workflow timing — feature gap",
      kind: "unsupported",
      gapKind: "feature",
      claim:
        "Response workflow timing is not specified in the feature description. The cited response obligation remains established.",
      citations: dedupeCitations(responseClauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  if (erasureClauses.length > 0 && retentionClauses.length > 0) {
    const firstErasure = erasureClauses[0];
    const firstRetention = retentionClauses[0];
    if (firstErasure !== undefined && firstRetention !== undefined) {
      rows.push({
        id: `conflict-cross-${firstErasure.section.id}-${firstRetention.section.id}`,
        topic: "Cross-statute erasure vs. retention",
        kind: "conflict",
        claim: `Possible conflict if the same records are subject to both the cited erasure duty under ${formatSectionLabel(firstErasure.section)} and retention duty under ${formatSectionLabel(firstRetention.section)}. Their overlap and resolution are not established by these excerpts alone.`,
        citations: dedupeCitations([toCitation(firstErasure), toCitation(firstRetention)]),
        impact: "none",
      });
    }
  }

  const consentClauses = byDomain.get("consent") ?? [];
  if (signals.mentionsNoOptIn && consentClauses.length > 0) {
    rows.push({
      id: "conflict-consent-optin",
      topic: "Consent requirement conflict",
      kind: "conflict",
      claim:
        "Possible conflict: processing without prior opt-in may be inconsistent with the quoted consent terms; applicability and conditions require review.",
      citations: dedupeCitations(consentClauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  const transferClauses = byDomain.get("transfer") ?? [];
  if (signals.mentionsCrossBorder && transferClauses.length > 0) {
    rows.push({
      id: "conflict-transfer-region",
      topic: "Cross-border replication conflict",
      kind: "conflict",
      claim:
        "Possible conflict: cross-region replication may engage the quoted transfer terms; applicability and conditions require review.",
      citations: dedupeCitations(transferClauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  const securityClauses = byDomain.get("security") ?? [];
  if (signals.mentionsUnencrypted && securityClauses.length > 0) {
    rows.push({
      id: "conflict-security-encryption",
      topic: "Security safeguard conflict",
      kind: "conflict",
      claim:
        "Possible conflict: unencrypted storage may be inconsistent with the quoted security terms; required safeguards need review.",
      citations: dedupeCitations(securityClauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  const automatedClauses = byDomain.get("automated") ?? [];
  if (signals.mentionsAutomatedDecision && automatedClauses.length > 0) {
    rows.push({
      id: "conflict-automated-review",
      topic: "Automated processing conflict",
      kind: "conflict",
      claim:
        "Possible conflict: the described automated processing may be inconsistent with the quoted safeguards; applicability requires review.",
      citations: dedupeCitations(automatedClauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  const seenObligationKey = new Set<string>();
  for (const [index, clause] of clauses.entries()) {
    const key = JSON.stringify([
      clause.section.jurisdiction,
      clause.section.sectionNumber,
      clause.exactQuote,
    ]);
    if (!seenObligationKey.has(key)) {
      seenObligationKey.add(key);
      rows.push({
        id: `obligation-${clause.section.id}-${clause.domain}-${index}`,
        topic: domainLabel(clause.domain),
        kind: "obligation",
        claim: formatObligationClaim(clause),
        citations: [toCitation(clause)],
        impact: "none",
      });
    }
  }

  if (featureHasText) {
    for (const featureDomain of signals.domains) {
      const covered = byDomain.get(featureDomain);
      if (covered === undefined || covered.length === 0) {
        rows.push({
          id: `unsupported-${featureDomain}`,
          topic: domainLabel(featureDomain),
          kind: "unsupported",
          claim: UNSUPPORTED_CLAIM_LABEL,
          citations: [],
          impact: "none",
        });
      }
    }
  }

  if (rows.length === 0) {
    rows.push({
      id: "unsupported-no-sources",
      topic: "Statutory coverage",
      kind: "unsupported",
      claim: UNSUPPORTED_CLAIM_LABEL,
      citations: [],
      impact: "none",
    });
  }

  return rows;
}

function buildWorkarounds(clauses: ReadonlyArray<ExtractedClause>): ReadonlyArray<WorkaroundItem> {
  const items: Array<WorkaroundItem> = [];
  const erasureClauses = clauses.filter((clause) => clause.domain === "erasure");
  const retentionClauses = clauses.filter((clause) => clause.domain === "retention");
  const consentClauses = clauses.filter((clause) => clause.domain === "consent");
  const transferClauses = clauses.filter((clause) => clause.domain === "transfer");

  if (erasureClauses.length > 0) {
    const deadlineText = erasureTarget(erasureClauses);
    const combinedCites = dedupeCitations(
      [...erasureClauses, ...retentionClauses].map((clause) => toCitation(clause)),
    );

    items.push({
      id: "workaround-crypto-shred",
      title: "Per-subject cryptographic erasure with segregated retention ledger",
      summary:
        retentionClauses.length > 0
          ? `Proposed technical solution: use an event-driven erasure queue targeting completion ${deadlineText}, assess per-subject encryption and key destruction for logs and backups, and segregate records covered by cited retention duties. Key destruction alone is not established as legally sufficient by these excerpts.`
          : `Proposed technical solution: replace delayed batch purges with an event-driven erasure queue targeting completion ${deadlineText}; assess per-subject key revocation and downstream deletion. The excerpts do not establish that key destruction alone fulfills erasure.`,
      safeguardsNote: `Design constraint: preserves cited erasure rights and deadlines without business-convenience deferral. Proposed technical solution, not guaranteed legal compliance; validate effectiveness and applicability.`,
      citations: combinedCites,
      impact: "none",
    });
  }

  if (consentClauses.length > 0) {
    items.push({
      id: "workaround-consent-gate",
      title: "Ingestion-time consent enforcement gate",
      summary:
        "Proposed technical solution: evaluate a consent gate before ingestion or downstream dispatch, with authorization and withdrawal handling mapped to the exact cited terms.",
      safeguardsNote:
        "Design constraint: preserves cited consent rights. Proposed technical solution, not guaranteed legal compliance; validate the gate against the quoted conditions.",
      citations: dedupeCitations(consentClauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  if (transferClauses.length > 0) {
    items.push({
      id: "workaround-region-pinning",
      title: "Jurisdiction-pinned storage and transfer policy router",
      summary:
        "Proposed technical solution: assess region-pinned storage and a transfer policy router against the quoted transfer terms before enabling cross-region replication.",
      safeguardsNote:
        "Design constraint: preserves cited transfer protections. Proposed technical solution, not guaranteed legal compliance; validate applicability and safeguards.",
      citations: dedupeCitations(transferClauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  if (items.length === 0 && clauses.length > 0) {
    items.push({
      id: "workaround-policy-enforcement",
      title: "Automated statutory control gate",
      summary:
        "Proposed technical solution: map each quoted duty to an explicit service-level policy check and an audit log for review before release.",
      safeguardsNote:
        "Design constraint: preserves cited deadlines and individual rights. Proposed technical solution, not guaranteed legal compliance; controls need validation.",
      citations: dedupeCitations(clauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  return items;
}

function buildSpec(
  clauses: ReadonlyArray<ExtractedClause>,
  matrix: ReadonlyArray<MatrixRow>,
): ReadonlyArray<SpecItem> {
  const spec: Array<SpecItem> = [];
  const byDomain = new Map<ComplianceDomain, Array<ExtractedClause>>();
  for (const clause of clauses) {
    const list = byDomain.get(clause.domain) ?? [];
    list.push(clause);
    byDomain.set(clause.domain, list);
  }

  const erasure = byDomain.get("erasure") ?? [];
  if (erasure.length > 0) {
    const targetText = erasureTarget(erasure);
    const cites = dedupeCitations(erasure.map((clause) => toCitation(clause)));
    spec.push(
      {
        id: "spec-arch-erasure",
        layer: "architecture",
        control: "Deletion & crypto-shredding pipeline",
        requirement: `Proposed technical solution: schedule deletion jobs ${targetText}; assess key revocation and downstream propagation against the cited erasure terms, without assuming key destruction is legally sufficient.`,
        citations: cites,
        impact: "none",
      },
      {
        id: "spec-policy-erasure",
        layer: "policy",
        control: "Erasure request SLA & confirmation",
        requirement: `Proposed policy: target erasure ${targetText}, with no business-convenience deferral. Keep response tracking separate from erasure completion.`,
        citations: cites,
        impact: "none",
      },
    );
  }

  const response = byDomain.get("response") ?? [];
  for (const [index, clause] of response.entries()) {
    const target =
      clause.duration === null
        ? "according to the quoted response terms"
        : `within ${clause.duration.raw}`;
    const cites = [toCitation(clause)];
    spec.push(
      {
        id: `spec-arch-response-${index}`,
        layer: "architecture",
        control: "Separate request-response tracker",
        requirement: `Proposed technical solution: track and send information on action taken ${target}, independently of erasure completion. Do not convert the response period into a deletion deadline.`,
        citations: cites,
        impact: "none",
      },
      {
        id: `spec-policy-response-${index}`,
        layer: "policy",
        control: "Response timing & action information",
        requirement: `Proposed policy: document information on action taken ${target} under the quoted response terms, separately from the erasure duty.`,
        citations: cites,
        impact: "none",
      },
    );
  }

  const retention = byDomain.get("retention") ?? [];
  if (retention.length > 0) {
    const dur = retention.find((clause) => clause.duration !== null)?.duration ?? null;
    const periodText = dur === null ? "for the cited statutory period" : `for at least ${dur.raw}`;
    const cites = dedupeCitations(retention.map((clause) => toCitation(clause)));
    spec.push(
      {
        id: "spec-arch-retention",
        layer: "architecture",
        control: "Segregated statutory records vault",
        requirement: `Proposed technical solution: isolate records covered by the quoted retention duty from analytics and configure retention ${periodText}, subject to applicability review.`,
        citations: cites,
        impact: "none",
      },
      {
        id: "spec-policy-retention",
        layer: "policy",
        control: "Retention scope boundary",
        requirement: `Proposed policy: map retention ${periodText} to the records specified by the excerpt; do not assume unrelated behavioral logs fall within that scope.`,
        citations: cites,
        impact: "none",
      },
    );
  }

  const otherDomains: ReadonlyArray<ComplianceDomain> = [
    "consent",
    "transfer",
    "notice",
    "security",
    "automated",
    "access",
    "general",
  ];
  for (const domain of otherDomains) {
    const group = byDomain.get(domain);
    if (group !== undefined && group.length > 0) {
      const cites = dedupeCitations(group.map((clause) => toCitation(clause)));
      spec.push(
        {
          id: `spec-arch-${domain}`,
          layer: "architecture",
          control: `${domainLabel(domain)} control`,
          requirement: `Proposed technical solution: map runtime checks to the exact quoted ${domainLabel(domain).toLowerCase()} terms; validate them rather than assuming legal compliance.`,
          citations: cites,
          impact: "none",
        },
        {
          id: `spec-policy-${domain}`,
          layer: "policy",
          control: `${domainLabel(domain)} operating policy`,
          requirement: `Proposed policy: document procedures addressing the quoted ${domainLabel(domain).toLowerCase()} terms, with applicability and effectiveness review.`,
          citations: cites,
          impact: "none",
        },
      );
    }
  }

  const unsupportedRows = matrix.filter((row) => row.kind === "unsupported");
  for (const row of unsupportedRows) {
    const gapKind = row.gapKind ?? "source";
    spec.push({
      id: `spec-policy-gap-${row.id}`,
      layer: "policy",
      gapKind,
      control: gapKind === "feature" ? row.topic : `${row.topic} — source gap`,
      requirement:
        gapKind === "feature"
          ? "Proposed policy: specify response workflow timing in the feature description against the cited response obligation. Missing feature timing does not mean the statutory source is missing."
          : UNSUPPORTED_CLAIM_LABEL,
      citations: gapKind === "feature" ? row.citations : [],
      impact: "none",
    });
  }

  return spec;
}

function citationFingerprint(citations: ReadonlyArray<CitationRef>): string {
  return citations.map((cite) => `${cite.sectionId}:${cite.exactQuote}`).join("|");
}

function hasAmendedCitation(
  citations: ReadonlyArray<CitationRef>,
  amendedIds: ReadonlySet<string>,
): boolean {
  return citations.some((cite) => amendedIds.has(cite.sectionId));
}

function applyImpact<
  T extends {
    readonly id: string;
    readonly citations: ReadonlyArray<CitationRef>;
    readonly impact: AmendmentImpactKind;
    readonly impactNote?: string;
  },
>(
  currentItems: ReadonlyArray<T>,
  previousItems: ReadonlyArray<T>,
  amendedIds: ReadonlySet<string>,
  amendedLabelsText: string,
  fingerprint: (item: T) => string,
): ReadonlyArray<T> {
  const prevMap = new Map<string, T>();
  for (const prev of previousItems) {
    prevMap.set(prev.id, prev);
  }

  return currentItems.map((item) => {
    const prev = prevMap.get(item.id);
    const touchesAmended = hasAmendedCitation(item.citations, amendedIds);

    if (prev === undefined) {
      if (touchesAmended || amendedIds.size > 0) {
        return {
          ...item,
          impact: "added",
          impactNote: `Added after amendment (${amendedLabelsText}).`,
        };
      }
      return item;
    }

    if (fingerprint(prev) !== fingerprint(item) || touchesAmended) {
      return {
        ...item,
        impact: "changed",
        impactNote: `Updated by amendment (${amendedLabelsText}).`,
      };
    }

    return item;
  });
}

export function runComplianceReview(
  feature: ProductFeature,
  sections: ReadonlyArray<StatuteSection>,
  previousReview: ComplianceReview | null,
  amendedSectionIds: ReadonlyArray<string>,
): ComplianceReview {
  const clauses = extractClauses(sections);
  const signals = analyzeFeature(feature);
  const featureHasText = feature.name.trim().length > 0 || feature.description.trim().length > 0;

  const rawMatrix = buildMatrixRows(clauses, signals, featureHasText);
  const rawWorkarounds = buildWorkarounds(clauses);
  const rawSpec = buildSpec(clauses, rawMatrix);

  const amendedIdSet = new Set(amendedSectionIds);
  const amendedLabels: Array<string> = [];
  for (const section of sections) {
    if (amendedIdSet.has(section.id)) {
      amendedLabels.push(formatSectionLabel(section));
    }
  }
  const amendedLabelsText = amendedLabels.length > 0 ? amendedLabels.join(", ") : "amended statute";

  if (previousReview === null || amendedIdSet.size === 0) {
    return {
      runNumber: previousReview === null ? 1 : previousReview.runNumber + 1,
      amendedSectionLabels: [],
      matrix: rawMatrix,
      workarounds: rawWorkarounds,
      spec: rawSpec,
    };
  }

  return {
    runNumber: previousReview.runNumber + 1,
    amendedSectionLabels: amendedLabels,
    matrix: applyImpact(
      rawMatrix,
      previousReview.matrix,
      amendedIdSet,
      amendedLabelsText,
      (row) => `${row.kind}::${row.claim}::${citationFingerprint(row.citations)}`,
    ),
    workarounds: applyImpact(
      rawWorkarounds,
      previousReview.workarounds,
      amendedIdSet,
      amendedLabelsText,
      (item) => `${item.title}::${item.summary}::${citationFingerprint(item.citations)}`,
    ),
    spec: applyImpact(
      rawSpec,
      previousReview.spec,
      amendedIdSet,
      amendedLabelsText,
      (item) => `${item.control}::${item.requirement}::${citationFingerprint(item.citations)}`,
    ),
  };
}

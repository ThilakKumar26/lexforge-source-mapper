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
    const key = `${cite.sectionId}::${cite.exactQuote}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(cite);
    }
  }
  return unique;
}

function formatObligationClaim(clause: ExtractedClause): string {
  const label = formatSectionLabel(clause.section);
  if (clause.duration !== null && clause.isImmediate) {
    return `${label} requires immediate action and fulfillment within ${clause.duration.raw}.`;
  }
  if (clause.duration !== null) {
    return `${label} establishes a ${clause.duration.raw} statutory timeframe for ${domainLabel(clause.domain).toLowerCase()}.`;
  }
  if (clause.isProhibition) {
    return `${label} prohibits or restricts ${domainLabel(clause.domain).toLowerCase()} unless cited statutory conditions are met.`;
  }
  return `${label} imposes a mandatory ${domainLabel(clause.domain).toLowerCase()} duty.`;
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

  for (const clause of erasureClauses) {
    const featureDelay = signals.batchDelayDays ?? signals.longestRetentionDays;
    if (clause.duration !== null && featureDelay !== null && featureDelay.days > clause.duration.days) {
      rows.push({
        id: `conflict-deadline-${clause.section.id}`,
        topic: "Deletion deadline conflict",
        kind: "conflict",
        claim: `Feature timing (${featureDelay.raw}) exceeds the cited ${clause.duration.raw} deadline in ${formatSectionLabel(clause.section)}.`,
        citations: [toCitation(clause)],
        impact: "none",
      });
    } else if (signals.mentionsAppendOnly) {
      rows.push({
        id: `conflict-immutable-${clause.section.id}`,
        topic: "Immutable storage vs. erasure right",
        kind: "conflict",
        claim: `Append-only storage in the feature conflicts with the erasure obligation in ${formatSectionLabel(clause.section)}.`,
        citations: [toCitation(clause)],
        impact: "none",
      });
    }
  }

  if (erasureClauses.length > 0 && retentionClauses.length > 0) {
    const firstErasure = erasureClauses[0];
    const firstRetention = retentionClauses[0];
    if (firstErasure !== undefined && firstRetention !== undefined) {
      rows.push({
        id: `conflict-cross-${firstErasure.section.id}-${firstRetention.section.id}`,
        topic: "Cross-statute erasure vs. retention",
        kind: "conflict",
        claim: `Erasure duty under ${formatSectionLabel(firstErasure.section)} intersects with mandatory record retention under ${formatSectionLabel(firstRetention.section)}; records must be cleanly separated rather than overriding either duty.`,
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
      claim: "Feature collects or processes data without prior opt-in, conflicting with cited consent requirements.",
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
      claim: "Feature replicates data across regions, triggering cited cross-border transfer restrictions.",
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
      claim: "Unencrypted storage described in the feature conflicts with cited security obligations.",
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
      claim: "Automated processing without human review conflicts with cited statutory safeguards.",
      citations: dedupeCitations(automatedClauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  const seenObligationKey = new Set<string>();
  for (const clause of clauses) {
    const key = `obligation-${clause.section.id}-${clause.domain}`;
    if (!seenObligationKey.has(key)) {
      seenObligationKey.add(key);
      const sameGroup = clauses.filter(
        (item) => item.section.id === clause.section.id && item.domain === clause.domain,
      );
      rows.push({
        id: key,
        topic: domainLabel(clause.domain),
        kind: "obligation",
        claim: formatObligationClaim(clause),
        citations: dedupeCitations(sameGroup.map((item) => toCitation(item))),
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
    const shortest = findShortestDuration(erasureClauses);
    const deadlineText =
      shortest === null ? "without undue delay" : `${shortest.raw} (strictest cited deadline)`;
    const combinedCites = dedupeCitations(
      [...erasureClauses, ...retentionClauses].map((clause) => toCitation(clause)),
    );

    items.push({
      id: "workaround-crypto-shred",
      title: "Per-subject cryptographic erasure with segregated retention ledger",
      summary:
        retentionClauses.length > 0
          ? `Encrypt user activity logs and backups with per-subject KMS keys so key destruction satisfies deletion across append-only storage within ${deadlineText}, while storing only minimal statutory tax/invoice fields in a separate immutable billing ledger.`
          : `Encrypt user records with per-subject KMS keys and replace delayed batch purges with an event-driven deletion queue that completes key destruction and downstream processor propagation within ${deadlineText}.`,
      safeguardsNote: `Preserves full statutory erasure rights and meets ${deadlineText} in full without delaying or narrowing user requests.`,
      citations: combinedCites,
      impact: "none",
    });
  }

  if (consentClauses.length > 0) {
    items.push({
      id: "workaround-consent-gate",
      title: "Ingestion-time consent enforcement gate",
      summary:
        "Evaluate a verifiable consent token before telemetry ingestion or downstream dispatch, blocking collection by default until affirmative authorization is logged and revoking pipelines immediately on withdrawal.",
      safeguardsNote: "Preserves cited consent and opt-in/opt-out rights in full without default-on workarounds.",
      citations: dedupeCitations(consentClauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  if (transferClauses.length > 0) {
    items.push({
      id: "workaround-region-pinning",
      title: "Jurisdiction-pinned storage and transfer policy router",
      summary:
        "Pin raw user telemetry to regional shards matching the subject's jurisdiction and block cross-region replication unless the cited statutory transfer safeguard is verified.",
      safeguardsNote: "Maintains full cited cross-border protections without bypassing regional restrictions.",
      citations: dedupeCitations(transferClauses.map((clause) => toCitation(clause))),
      impact: "none",
    });
  }

  if (items.length === 0 && clauses.length > 0) {
    items.push({
      id: "workaround-policy-enforcement",
      title: "Automated statutory control gate",
      summary:
        "Bind each cited statutory rule to an explicit service-level policy check and automated compliance audit log so engineering controls enforce every cited requirement before release.",
      safeguardsNote: "Enforces cited obligations in full without relaxing statutory deadlines or individual rights.",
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
    const shortest = findShortestDuration(erasure);
    const targetText = shortest === null ? "without undue delay" : `within ${shortest.raw}`;
    const cites = dedupeCitations(erasure.map((clause) => toCitation(clause)));
    spec.push(
      {
        id: "spec-arch-erasure",
        layer: "architecture",
        control: "Deletion & crypto-shredding pipeline",
        requirement: `Execute automated deletion jobs and per-subject key revocation ${targetText}, including downstream service-provider cascade calls.`,
        citations: cites,
        impact: "none",
      },
      {
        id: "spec-policy-erasure",
        layer: "policy",
        control: "Erasure request SLA & confirmation",
        requirement: `Verify and fulfill user deletion requests ${targetText} with status confirmation and zero business-convenience deferral.`,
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
        requirement: `Isolate required financial/statutory records from general analytics stores and retain them intact ${periodText}.`,
        citations: cites,
        impact: "none",
      },
      {
        id: "spec-policy-retention",
        layer: "policy",
        control: "Retention scope boundary",
        requirement: `Limit immutable retention strictly to records required by cited text ${periodText}; exclude non-essential behavioral logs.`,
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
          requirement: `Implement runtime enforcement checks satisfying the cited ${domainLabel(domain).toLowerCase()} terms before data processing proceeds.`,
          citations: cites,
          impact: "none",
        },
        {
          id: `spec-policy-${domain}`,
          layer: "policy",
          control: `${domainLabel(domain)} operating policy`,
          requirement: `Document auditable procedures enforcing every obligation quoted in the cited ${domainLabel(domain).toLowerCase()} section(s).`,
          citations: cites,
          impact: "none",
        },
      );
    }
  }

  const unsupportedRows = matrix.filter((row) => row.kind === "unsupported");
  for (const row of unsupportedRows) {
    spec.push({
      id: `spec-policy-gap-${row.id}`,
      layer: "policy",
      control: `${row.topic} — source gap`,
      requirement: UNSUPPORTED_CLAIM_LABEL,
      citations: [],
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
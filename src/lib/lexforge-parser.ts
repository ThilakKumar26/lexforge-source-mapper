import type { CitationRef, ProductFeature, StatuteSection } from "./lexforge-types";

export type ComplianceDomain =
  | "erasure"
  | "response"
  | "retention"
  | "consent"
  | "notice"
  | "security"
  | "transfer"
  | "automated"
  | "access"
  | "general";

export interface DurationMatch {
  readonly raw: string;
  readonly days: number;
}

export interface ExtractedClause {
  readonly section: StatuteSection;
  readonly exactQuote: string;
  readonly domain: ComplianceDomain;
  readonly duration: DurationMatch | null;
  readonly isImmediate: boolean;
  readonly isProhibition: boolean;
}

export interface FeatureSignals {
  readonly domains: ReadonlyArray<ComplianceDomain>;
  readonly longestRetentionDays: DurationMatch | null;
  readonly batchDelayDays: DurationMatch | null;
  readonly responseDelayDays: DurationMatch | null;
  readonly mentionsAppendOnly: boolean;
  readonly mentionsNoOptIn: boolean;
  readonly mentionsCrossBorder: boolean;
  readonly mentionsAutomatedDecision: boolean;
  readonly mentionsUnencrypted: boolean;
}

interface DomainRule {
  readonly domain: ComplianceDomain;
  readonly label: string;
  readonly pattern: RegExp;
}

const DOMAIN_RULES: ReadonlyArray<DomainRule> = [
  {
    domain: "response",
    label: "Request response & information on action taken",
    pattern:
      /\b(provide information on action taken|respond|response|reply|acknowledg(e|ment))\b/iu,
  },
  {
    domain: "erasure",
    label: "Data erasure & deletion",
    pattern: /\b(eras(e|ure)|delet(e|ion)|right to be forgotten|purge|remove personal)\b/iu,
  },
  {
    domain: "retention",
    label: "Record retention & preservation",
    pattern:
      /\b(retain|retention|preserv(e|ation)|books of account|invoice|ledger|archive|keep records)\b/iu,
  },
  {
    domain: "consent",
    label: "User consent & opt-in / opt-out",
    pattern:
      /\b(consent|opt[\s-]?in|opt[\s-]?out|withdraw|prior authorization|affirmative permission)\b/iu,
  },
  {
    domain: "transfer",
    label: "Cross-border data transfer",
    pattern:
      /\b(cross[\s-]?border|third country|international transfer|adequacy|outside the|across regions|data localization)\b/iu,
  },
  {
    domain: "notice",
    label: "Disclosure & breach notification",
    pattern:
      /\b(notif(y|ication)|disclos(e|ure)|inform the|privacy notice|data breach|transparency)\b/iu,
  },
  {
    domain: "security",
    label: "Security & encryption safeguards",
    pattern:
      /\b(encrypt(ion|ed)?|pseudonymi[sz]|safeguard|security measure|access control|unencrypted|plaintext)\b/iu,
  },
  {
    domain: "automated",
    label: "Automated decision-making & profiling",
    pattern:
      /\b(automated decision|profil(e|ing)|algorithmic|human review|human intervention|scoring)\b/iu,
  },
  {
    domain: "access",
    label: "Data access, portability & rectification",
    pattern: /\b(right of access|portab(le|ility)|rectif(y|ication)|copy of personal|export)\b/iu,
  },
];

const DURATION_REGEX = /(\d+)[\s-]*(hour|hours|day|days|week|weeks|month|months|year|years)\b/giu;
const ONE_MONTH_REGEX = /\bone\s+month\b/iu;
const IMMEDIATE_REGEX = /\b(without undue delay|immediately|promptly)\b/iu;
const PROHIBITION_REGEX = /\b(shall not|must not|may not|prohibited|unlawful|without prior)\b/iu;
const MANDATE_REGEX =
  /\b(shall|must|required to|obligation|has the right|entitled to|may request|prohibited)\b/iu;

export function domainLabel(domain: ComplianceDomain): string {
  const found = DOMAIN_RULES.find((rule) => rule.domain === domain);
  if (found !== undefined) {
    return found.label;
  }
  return "General statutory provision";
}

export function splitVerbatimSentences(text: string): ReadonlyArray<string> {
  const matches = text.match(/[^.!?\n]+(?:[.!?]+|$)/gu);
  if (matches === null) {
    return [];
  }
  const sentences: Array<string> = [];
  for (const segment of matches) {
    const trimmed = segment.trim();
    if (trimmed.length >= 12) {
      sentences.push(trimmed);
    }
  }
  if (sentences.length === 0 && text.trim().length > 0) {
    return [text.trim()];
  }
  return sentences;
}

export function parseDurations(text: string): ReadonlyArray<DurationMatch> {
  const results: Array<DurationMatch> = [];
  const matches = text.matchAll(DURATION_REGEX);
  for (const match of matches) {
    const rawNum = match[1];
    const rawUnit = match[2];
    if (rawNum !== undefined && rawUnit !== undefined) {
      const amount = Math.trunc(Number(rawNum));
      const unit = rawUnit.toLowerCase();
      let days = amount;
      if (unit.startsWith("hour")) {
        days = Math.max(1, Math.round((amount / 24) * 10) / 10);
      } else if (unit.startsWith("week")) {
        days = amount * 7;
      } else if (unit.startsWith("month")) {
        days = amount * 30;
      } else if (unit.startsWith("year")) {
        days = amount * 365;
      }
      results.push({ raw: match[0], days });
    }
  }
  if (results.length === 0 && ONE_MONTH_REGEX.test(text)) {
    results.push({ raw: "one month", days: 30 });
  }
  return results;
}

function detectDomains(text: string): ReadonlyArray<ComplianceDomain> {
  const matched: Array<ComplianceDomain> = [];
  for (const rule of DOMAIN_RULES) {
    if (rule.pattern.test(text)) {
      matched.push(rule.domain);
    }
  }
  return matched;
}

export function extractClauses(
  sections: ReadonlyArray<StatuteSection>,
): ReadonlyArray<ExtractedClause> {
  const clauses: Array<ExtractedClause> = [];
  const seen = new Set<string>();
  for (const section of sections) {
    const sentences = splitVerbatimSentences(section.exactText);

    for (const sentence of sentences) {
      const domains = detectDomains(sentence);
      const durations = parseDurations(sentence);
      const shortestDuration =
        durations.length > 0
          ? durations.reduce((best, cur) => (cur.days < best.days ? cur : best))
          : null;
      const isImmediate = IMMEDIATE_REGEX.test(sentence);
      const isProhibition = PROHIBITION_REGEX.test(sentence);
      const isMandate = MANDATE_REGEX.test(sentence);

      if (!isMandate && !isProhibition) {
        continue;
      }

      // A request-response period is not an erasure deadline, even in a section about erasure.
      const clauseDomains: ReadonlyArray<ComplianceDomain> = domains.includes("response")
        ? ["response"]
        : domains.length > 0
          ? domains
          : ["general"];
      for (const domain of clauseDomains) {
        const key = JSON.stringify([section.jurisdiction, section.sectionNumber, sentence, domain]);
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        clauses.push({
          section,
          exactQuote: sentence,
          domain,
          duration: shortestDuration,
          isImmediate,
          isProhibition,
        });
      }
    }
  }
  return clauses;
}

export function analyzeFeature(feature: ProductFeature): FeatureSignals {
  const combined = `${feature.name}. ${feature.description}`;
  const domains = detectDomains(combined);
  const clauses = combined
    .split(/[.!?;,\n]+/u)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  let longestRetentionDays: DurationMatch | null = null;
  let batchDelayDays: DurationMatch | null = null;
  let responseDelayDays: DurationMatch | null = null;

  for (const clauseText of clauses) {
    const durations = parseDurations(clauseText);
    const isResponse = detectDomains(clauseText).includes("response");
    for (const dur of durations) {
      if (isResponse && (responseDelayDays === null || dur.days > responseDelayDays.days)) {
        responseDelayDays = dur;
      }
      if (
        !isResponse &&
        /\b(batch|delete|deletion|erase|erasure|fulfill|process|delay|quarterly|request)\b/iu.test(
          clauseText,
        ) &&
        (batchDelayDays === null || dur.days > batchDelayDays.days)
      ) {
        batchDelayDays = dur;
      }
      if (
        /\b(stor|retain|keep|archive|append|log|backup|analytics|snapshot)\b/iu.test(clauseText) &&
        (longestRetentionDays === null || dur.days > longestRetentionDays.days)
      ) {
        longestRetentionDays = dur;
      }
    }
  }

  return {
    domains,
    longestRetentionDays,
    batchDelayDays,
    responseDelayDays,
    mentionsAppendOnly:
      /\b(append[\s-]?only|immutable|write[\s-]?once|cannot delete|backup snapshot)\b/iu.test(
        combined,
      ),
    mentionsNoOptIn:
      /\b(without prior opt[\s-]?in|without consent|default[\s-]?on|pre[\s-]?checked|auto[\s-]?enroll|no opt[\s-]?out)\b/iu.test(
        combined,
      ),
    mentionsCrossBorder:
      /\b(across regions|cross[\s-]?border|global replicat|third countr|international|multi[\s-]?region)\b/iu.test(
        combined,
      ),
    mentionsAutomatedDecision:
      /\b(automated decision|auto[\s-]?reject|profil(e|ing)|scoring|without human)\b/iu.test(
        combined,
      ),
    mentionsUnencrypted: /\b(plaintext|unencrypted|clear[\s-]?text|no encryption)\b/iu.test(
      combined,
    ),
  };
}

export function toCitation(clause: ExtractedClause): CitationRef {
  return {
    sectionId: clause.section.id,
    jurisdiction: clause.section.jurisdiction,
    sectionNumber: clause.section.sectionNumber,
    exactQuote: clause.exactQuote,
  };
}

export function findShortestDuration(
  clauses: ReadonlyArray<ExtractedClause>,
): DurationMatch | null {
  let shortest: DurationMatch | null = null;
  for (const clause of clauses) {
    if (clause.duration !== null && (shortest === null || clause.duration.days < shortest.days)) {
      shortest = clause.duration;
    }
  }
  return shortest;
}

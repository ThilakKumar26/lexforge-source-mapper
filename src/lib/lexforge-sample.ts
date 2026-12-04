import { z } from "zod";

import type { ProductFeature, StatuteSection } from "./lexforge-types";

const STORAGE_KEY = "lexforge:workspace:v1";

const featureSchema = z.object({
  name: z.string(),
  description: z.string(),
});

const statuteSectionSchema = z.object({
  id: z.string(),
  jurisdiction: z.string(),
  sectionNumber: z.string(),
  exactText: z.string(),
  amended: z.boolean(),
  previousText: z.string().optional(),
  revision: z.number().int().positive(),
});

const workspaceSchema = z.object({
  feature: featureSchema,
  sections: z.array(statuteSectionSchema),
});

export interface LexForgeWorkspace {
  readonly feature: ProductFeature;
  readonly sections: ReadonlyArray<StatuteSection>;
}

export const STARTER_FEATURE: ProductFeature = {
  name: "Account Activity Archive & 90-Day Analytics Pipeline",
  description:
    "Stores full user activity logs and account records in append-only analytics storage for 90 days, processes account deletion requests in quarterly 60-day batch jobs, keeps billing invoices for 5 years, and replicates telemetry across regions without prior opt-in.",
};

export const STARTER_SECTIONS: ReadonlyArray<StatuteSection> = [
  {
    id: "sec-eu-gdpr-17",
    jurisdiction: "EU GDPR",
    sectionNumber: "Art. 17(1) & Art. 12(3)",
    exactText:
      "The data subject shall have the right to obtain from the controller the erasure of personal data concerning him or her without undue delay and the controller shall have the obligation to erase personal data without undue delay. The controller shall provide information on action taken on a request within one month (30 days) of receipt of the request.",
    amended: false,
    revision: 1,
  },
  {
    id: "sec-ca-ccpa-1798",
    jurisdiction: "California CCPA",
    sectionNumber: "§ 1798.105(c)",
    exactText:
      "A business that receives a verifiable consumer request from a consumer to delete the consumer's personal information shall delete the consumer's personal information from its records within 45 days and direct any service providers to delete the consumer's personal information from their records.",
    amended: false,
    revision: 1,
  },
  {
    id: "sec-us-fin-record",
    jurisdiction: "US Federal Tax Code",
    sectionNumber: "26 CFR § 1.6001-1",
    exactText:
      "Any person subject to tax shall retain permanent books of account or records, including billing invoices and transaction ledgers, sufficient to establish gross income and deductions for a minimum retention period of 5 years.",
    amended: false,
    revision: 1,
  },
];

function toStatuteSection(parsed: z.infer<typeof statuteSectionSchema>): StatuteSection {
  if (parsed.previousText !== undefined) {
    return {
      id: parsed.id,
      jurisdiction: parsed.jurisdiction,
      sectionNumber: parsed.sectionNumber,
      exactText: parsed.exactText,
      amended: parsed.amended,
      previousText: parsed.previousText,
      revision: parsed.revision,
    };
  }
  return {
    id: parsed.id,
    jurisdiction: parsed.jurisdiction,
    sectionNumber: parsed.sectionNumber,
    exactText: parsed.exactText,
    amended: parsed.amended,
    revision: parsed.revision,
  };
}

export function loadSavedWorkspace(): LexForgeWorkspace | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      return null;
    }
    const decoded: unknown = JSON.parse(raw);
    const parsed = workspaceSchema.safeParse(decoded);
    if (parsed.success) {
      return {
        feature: parsed.data.feature,
        sections: parsed.data.sections.map(toStatuteSection),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveWorkspace(workspace: LexForgeWorkspace): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
  } catch {
    // Storage may be unavailable in private browsing contexts.
  }
}

export function formatSectionLabel(section: Pick<StatuteSection, "jurisdiction" | "sectionNumber">): string {
  return `${section.jurisdiction} · ${section.sectionNumber}`;
}
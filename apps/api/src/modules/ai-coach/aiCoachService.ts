import type {
  AiExplanationResponse,
  CreditDiagnosis,
  CreditFindingRecord,
} from "@credup/shared-types";
import { logger } from "../../config/logger.js";

const RULE_PLAIN_EXPLANATIONS: Record<
  string,
  { summary: string; why: string }
> = {
  HIGH_CARD_UTILIZATION: {
    summary:
      "This credit card is currently using a high share of its reported credit limit relative to CredUp's heuristic bands.",
    why: "Higher revolving utilization reduces available credit and is a commonly reviewed credit-profile factor. CredUp's 50% and 70% cutoffs are product heuristics, not official CIBIL thresholds.",
  },
  OVER_LIMIT_UTILIZATION: {
    summary:
      "The reported balance exceeds the reported credit limit on this card (above 100%).",
    why: "Over-limit positions can involve fees or lender alerts and reduce available credit below zero. Verify recent charges and interest before planning repayment.",
  },
  HIGH_AGGREGATE_UTILIZATION: {
    summary:
      "Across all eligible open revolving accounts combined, reported balances take up a large share of total reported credit limits.",
    why: "Aggregate utilization shows overall revolving credit usage. Paying down balances after reserving minimum dues lowers both the total balance and the ratio.",
  },
  OVERDUE_REPORTED: {
    summary:
      "This report shows a past-due amount or overdue payment status on the referenced account.",
    why: "Payment timeliness is one of the most important credit-history factors. Confirm whether the overdue entry matches your bank statements before choosing next steps.",
  },
  HISTORICAL_DPD_PRESENT: {
    summary:
      "No current overdue balance is shown, but past months contain days-past-due (DPD) markers.",
    why: "Historical markers remain visible unless a lender confirms an error. Consistent on-time payments going forward support steadier credit behaviour.",
  },
  SETTLED_STATUS_PRESENT: {
    summary:
      "This account carries a 'Settled' status, meaning it was resolved differently from a standard full scheduled closure.",
    why: "A settled status is not automatically a reporting error and cannot be switched to 'Closed' without lender confirmation. Check your written settlement agreement.",
  },
  POSSIBLE_DUPLICATE_TRADELINE: {
    summary:
      "Two entries share matching lender, masked reference, account type, and opening date details.",
    why: "A duplicate entry can overstate reported balances or limits if confirmed. Always compare against statements before preparing a dispute draft.",
  },
  CLOSED_ACCOUNT_WITH_OPEN_STATUS: {
    summary:
      "This entry contains conflicting status fields indicating both active and closed states.",
    why: "Conflicting status metadata can cause confusion during lender reviews. Written closure confirmation or a no-dues letter is typically used when raising a dispute.",
  },
  MISSING_CREDIT_LIMIT: {
    summary:
      "A revolving account has no positive reported limit in the current input.",
    why: "Rather than guessing zero (which would distort ratios), CredUp excluded this card from utilization calculations until you confirm the actual limit.",
  },
  UNKNOWN_REPORT_DATE: {
    summary:
      "No report date was supplied, so CredUp cannot verify how fresh this snapshot is.",
    why: "Enquiry lookback windows and due-date checks depend on knowing when the report was generated.",
  },
  RECENT_ENQUIRIES_CLUSTER: {
    summary:
      "Several credit enquiries appear within CredUp's 90-day lookback window.",
    why: "CredUp's 90-day window is a review heuristic, not an official bureau scoring window. Confirm each enquiry was authorized by you.",
  },
  NO_SCORE_AVAILABLE: {
    summary:
      "This report does not contain a numeric bureau score (common for new-to-credit or thin files).",
    why: "No-history is never displayed as zero or poor credit. Building steady, affordable on-time payment habits over time is the standard starting point.",
  },
};

const STANDARD_LIMITATIONS = [
  "This explanation is grounded strictly in the structured finding returned by CredUp's deterministic rule engine.",
  "It does not calculate balances, optimizer allocations, or official bureau score points.",
  "CredUp is an educational planning tool, not a credit bureau, lender, or legal adviser.",
];

export interface AiCoachOptions {
  llmProvider?: string;
  llmApiKey?: string;
}

/**
 * Optional AI Coach explanation adapter.
 * Sends ONLY the minimum structured finding fields (ruleCode, factor, severity, title,
 * recommendedAction) — never raw reports, account numbers, names, PAN, or Aadhaar.
 * Falls back cleanly to a deterministic plain-language template when unconfigured.
 */
export class AiCoachService {
  private readonly llmProvider?: string;
  private readonly llmApiKey?: string;

  constructor(options: AiCoachOptions = {}) {
    this.llmProvider = options.llmProvider?.toLowerCase();
    this.llmApiKey = options.llmApiKey;
  }

  public isLlmEnabled(): boolean {
    return this.llmProvider === "openai" && Boolean(this.llmApiKey);
  }

  public async explainFinding(
    finding: CreditFindingRecord
  ): Promise<AiExplanationResponse> {
    const groundedFields = [
      "ruleCode",
      "factor",
      "severity",
      "horizon",
      "title",
      "recommendedAction",
    ];

    const template = RULE_PLAIN_EXPLANATIONS[finding.ruleCode] ?? {
      summary: finding.explanation,
      why: "This item was flagged by CredUp's transparent rule checks for your review.",
    };

    if (this.isLlmEnabled()) {
      const llmText = await this.tryExternalLlm(
        "Explain this credit-report finding in 2 calm, plain sentences. Never invent score weights, predict score points, guarantee outcomes, or perform math.",
        {
          ruleCode: finding.ruleCode,
          factor: finding.factor,
          severity: finding.severity,
          title: finding.title,
          recommendedAction: finding.recommendedAction,
        }
      );
      if (llmText) {
        return {
          findingId: finding.id,
          ruleCode: finding.ruleCode,
          source: "LLM_ADAPTER",
          plainLanguageSummary: llmText,
          whyItMatters: template.why,
          suggestedNextStep: finding.recommendedAction,
          limitations: STANDARD_LIMITATIONS,
          groundedFieldsUsed: groundedFields,
        };
      }
    }

    return {
      findingId: finding.id,
      ruleCode: finding.ruleCode,
      source: "DETERMINISTIC_TEMPLATE",
      plainLanguageSummary: `${finding.title}. ${template.summary}`,
      whyItMatters: template.why,
      suggestedNextStep: finding.recommendedAction,
      limitations: STANDARD_LIMITATIONS,
      groundedFieldsUsed: groundedFields,
    };
  }

  public async explainDiagnosisSummary(
    diagnosis: CreditDiagnosis
  ): Promise<AiExplanationResponse> {
    const topIssues = diagnosis.findings.filter((f) => !f.dismissed).slice(0, 3);
    const snapshotLabel = diagnosis.isSynthetic
      ? "synthetic snapshot"
      : "credit report snapshot";

    const templateSummary =
      topIssues.length === 0
        ? `Your current ${snapshotLabel} shows no active warnings across CredUp's deterministic checks.`
        : `CredUp surfaced ${diagnosis.findings.length} finding(s) across this ${snapshotLabel}. Primary items to review: ${topIssues
            .map((t) => t.title)
            .join("; ")}.`;

    if (this.isLlmEnabled()) {
      const llmText = await this.tryExternalLlm(
        "Summarize these structured credit-profile findings in 2 calm, plain sentences. Never invent score weights, predict score points, guarantee outcomes, or perform math.",
        {
          overallStatus: diagnosis.overallStatus,
          findingCount: diagnosis.findings.length,
          topFindings: topIssues.map((t) => ({
            ruleCode: t.ruleCode,
            severity: t.severity,
            title: t.title,
          })),
        }
      );
      if (llmText) {
        return {
          findingId: null,
          ruleCode: null,
          source: "LLM_ADAPTER",
          plainLanguageSummary: llmText,
          whyItMatters:
            "Focusing on accurate report data, timely minimum dues, and affordable revolving paydown is clearer and safer than chasing guessed score points.",
          suggestedNextStep:
            topIssues[0]?.recommendedAction ??
            "Continue reviewing due dates and import a refreshed report when available.",
          limitations: STANDARD_LIMITATIONS,
          groundedFieldsUsed: ["overallStatus", "findings.length", "topFindings[].title"],
        };
      }
    }

    return {
      findingId: null,
      ruleCode: null,
      source: "DETERMINISTIC_TEMPLATE",
      plainLanguageSummary: templateSummary,
      whyItMatters:
        "Focusing on accurate report data, timely minimum dues, and affordable revolving paydown is clearer and safer than chasing guessed score points.",
      suggestedNextStep:
        topIssues[0]?.recommendedAction ??
        "Continue reviewing due dates and import a refreshed report when available.",
      limitations: STANDARD_LIMITATIONS,
      groundedFieldsUsed: ["overallStatus", "findings.length", "topFindings[].title"],
    };
  }

  private async tryExternalLlm(
    systemPrompt: string,
    structuredPayload: Record<string, unknown>
  ): Promise<string | null> {
    if (!this.isLlmEnabled()) {
      return null;
    }
    try {
      const response = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.llmApiKey}`,
        },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          max_tokens: 180,
          temperature: 0.2,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: JSON.stringify(structuredPayload) },
          ],
        }),
      });
      if (!response.ok) return null;
      const json = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return json.choices?.[0]?.message?.content?.trim() || null;
    } catch {
      logger.debug("Optional LLM adapter failed; using template fallback.");
      return null;
    }
  }
}

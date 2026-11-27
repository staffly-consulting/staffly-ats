import { inngest, type StafflyEvents } from "@/inngest/client";
import { readMandatoryCriteria, readOptionalCriteria } from "@/lib/criteria";
import { checkSubscription } from "@/lib/entitlements";
import { isDecisionStatus } from "@/lib/hiring-stage";
import { prisma } from "@/lib/prisma";
import { computeScore } from "@/lib/scoring";
import { judgeCandidate } from "@/lib/scoring-ai";
import { parseExtractedData } from "@/lib/validations/resume";
import { buildScoreBreakdown } from "@/lib/validations/scoring";
import {
  knockoutResults,
  parseStoredAnswers,
} from "@/lib/validations/application-form";

/**
 * `candidate/ready-for-scoring` → a `CandidateScore` row.
 *
 * Fired from two places, because a candidate becomes scoreable when *either*
 * half lands last:
 *   - extraction finishes and the candidate is already assigned to a job post
 *   - a recruiter assigns an already-extracted candidate to a job post
 *
 * Both point here. Re-firing is safe: an existing score is overwritten only
 * when `force` is set (the Re-score button), and otherwise the run exits early.
 */

type ReadyForScoring = StafflyEvents["candidate/ready-for-scoring"];

export const scoreCandidateFunction = inngest.createFunction(
  {
    id: "score-candidate",
    name: "Score candidate against job criteria",
    retries: 3,
    concurrency: { key: "event.data.orgId", limit: 3 },
    // Per-org ceiling on model calls, independent of what triggered them.
    //
    // `concurrency` above paces work; it does not bound it — three at a time,
    // forever, is still unbounded spend. This is the bound. It sits below the
    // per-candidate cap in `candidate-actions.ts` because the two catch
    // different things: that one stops one candidate being re-run in a loop,
    // this one stops any single tenant becoming the whole Anthropic bill.
    //
    // Sized well above real ingestion — a busy agency forwarding a morning's
    // applications stays under it — so it only bites on a runaway.
    throttle: { key: "event.data.orgId", limit: 30, period: "1m" },
    triggers: [{ event: "candidate/ready-for-scoring" }],
  },
  async ({ event, step, logger }) => {
    const { orgId, candidateId, force, restoreStatus } =
      event.data as ReadyForScoring;

    // -------------------------------------------------------------------
    // 0. No active subscription, no model call.
    //
    // Job posts outlive a lapsed subscription, so without this an org that
    // cancelled could keep scoring through assign and re-score indefinitely.
    // Nothing is written, so the candidate scores normally after reactivation.
    // -------------------------------------------------------------------
    const subscription = await step.run("check-subscription", () =>
      checkSubscription(orgId),
    );
    if (!subscription.active) {
      logger.warn(
        `[score-candidate] org ${orgId} has no active subscription (${subscription.reason}); not scoring ${candidateId}`,
      );
      return { skipped: "subscription-inactive" };
    }

    // -------------------------------------------------------------------
    // 1. Gather everything, org-scoped, and decide whether to proceed.
    // -------------------------------------------------------------------
    const context = await step.run("load-context", async () => {
      const candidate = await prisma.candidate.findFirst({
        where: { id: candidateId, orgId },
        select: {
          id: true,
          jobPostId: true,
          extractedData: true,
          referral: { select: { id: true } },
          hiddenTextNote: true,
          applicationAnswers: true,
          jobPost: {
            select: {
              id: true,
              orgId: true,
              mandatoryCriteria: true,
              optionalCriteria: true,
              referralPriorityEnabled: true,
              referralBonusWeight: true,
            },
          },
          scores: { select: { id: true, jobPostId: true } },
        },
      });

      if (!candidate) return { skip: "candidate-not-found" as const };
      if (!candidate.jobPostId || !candidate.jobPost) {
        return { skip: "not-assigned-to-a-job-post" as const };
      }

      // Extraction has not produced anything to judge. Leave the status alone —
      // the candidate is not broken, just not ready.
      const profile = parseExtractedData(candidate.extractedData);
      if (!profile) return { skip: "no-extracted-data" as const };

      // The unique constraint on [candidateId, jobPostId] means a second run
      // would collide. Treat that as "already scored" rather than an error.
      const alreadyScored = candidate.scores.some(
        (score) => score.jobPostId === candidate.jobPostId,
      );
      if (alreadyScored && !force) {
        return { skip: "already-scored" as const };
      }

      const optional = readOptionalCriteria(candidate.jobPost.optionalCriteria);

      // Resolve preferred universities to names for the bonus check. Scoped by
      // org: the ids live in the job post's JSON and are otherwise unvalidated.
      const preferredUniversities =
        optional.preferredUniversityIds.length > 0
          ? await prisma.universityPreference.findMany({
              where: { orgId, id: { in: optional.preferredUniversityIds } },
              select: { name: true },
            })
          : [];

      return {
        jobPostId: candidate.jobPost.id,
        profile,
        mandatoryCriteria: readMandatoryCriteria(
          candidate.jobPost.mandatoryCriteria,
        ),
        optionalCriteria: optional.criteria,
        // A referral only counts when a Referral row exists. The candidate's own
        // claim in `extractedData.referralMentioned` is not evidence.
        hasVerifiedReferral: candidate.referral !== null,
        // Deterministic, recorded at extraction time. Carried through so the
        // recruiter sees the manipulation attempt on the scored candidate,
        // where they are actually looking.
        hiddenTextNote: candidate.hiddenTextNote,
        referralBonusWeight: candidate.jobPost.referralPriorityEnabled
          ? candidate.jobPost.referralBonusWeight
          : 0,
        preferredUniversityNames: preferredUniversities.map((u) => u.name),
        // Apply-form requirements, judged here by code from the answers as
        // they were given (rule snapshot included). Empty for emailed
        // candidates.
        knockouts: knockoutResults(
          parseStoredAnswers(candidate.applicationAnswers),
        ),
      };
    });

    if ("skip" in context) {
      logger.info(
        `[score-candidate] ${candidateId}: skipped (${context.skip})`,
      );
      return { skipped: context.skip };
    }

    const hasAiCriteria =
      context.mandatoryCriteria.length > 0 ||
      context.optionalCriteria.length > 0;

    if (!hasAiCriteria && context.knockouts.length === 0) {
      logger.warn(
        `[score-candidate] job post ${context.jobPostId} has no criteria; nothing to score against`,
      );
      return { skipped: "job-post-has-no-criteria" };
    }

    await step.run("mark-processing", () =>
      prisma.candidate.updateMany({
        where: { id: candidateId, orgId },
        data: { status: "PROCESSING" },
      }),
    );

    // -------------------------------------------------------------------
    // 2. Per-criterion verdicts from the model. No numbers involved.
    // -------------------------------------------------------------------
    // A job judged only on apply-form requirements needs no model call: there
    // is nothing for the model to read the resume against.
    const outcome = hasAiCriteria
      ? await step.run("judge-criteria", () =>
          judgeCandidate({
            profile: context.profile,
            mandatoryCriteria: context.mandatoryCriteria,
            optionalCriteria: context.optionalCriteria,
          }),
        )
      : {
          ok: true as const,
          data: {
            criteria: [] as { criterionId: string; met: boolean; rationale: string }[],
            overallRationale:
              "Scored on the application's required answers only; this job has no screening criteria.",
          },
          usage: null,
        };

    if (outcome.usage) {
      logger.info("[score-candidate] usage", {
        candidateId,
        orgId,
        model: outcome.usage.model,
        attempts: outcome.usage.attempts,
        inputTokens: outcome.usage.inputTokens,
        outputTokens: outcome.usage.outputTokens,
        criteriaCount:
          context.mandatoryCriteria.length + context.optionalCriteria.length,
        estimatedCostUsd: Number(outcome.usage.estimatedCostUsd.toFixed(5)),
      });
    }

    if (!outcome.ok) {
      await step.run("mark-error", () =>
        prisma.candidate.updateMany({
          where: { id: candidateId, orgId },
          data: { status: "ERROR" },
        }),
      );
      await step.sendEvent("notify-scoring-failed", {
        name: "candidate/processing-failed",
        data: { orgId, candidateId, stage: "scoring" },
      });
      logger.error(
        `[score-candidate] judgement failed for ${candidateId}: ${outcome.error}`,
      );
      return { status: "ERROR", reason: outcome.error };
    }

    // -------------------------------------------------------------------
    // 3. The arithmetic. Pure, in our code, from the model's verdicts.
    // -------------------------------------------------------------------
    const result = computeScore({
      mandatoryCriteria: context.mandatoryCriteria,
      optionalCriteria: context.optionalCriteria,
      judgements: outcome.data.criteria,
      overallRationale: outcome.data.overallRationale,
      referralBonusWeight: context.referralBonusWeight,
      hasVerifiedReferral: context.hasVerifiedReferral,
      candidateUniversity: context.profile.university,
      preferredUniversityNames: context.preferredUniversityNames,
      hiddenTextNote: context.hiddenTextNote,
      knockouts: context.knockouts,
    });

    // -------------------------------------------------------------------
    // 4. Persist.
    // -------------------------------------------------------------------
    await step.run("save-score", async () => {
      await prisma.candidateScore.upsert({
        where: {
          candidateId_jobPostId: {
            candidateId,
            jobPostId: context.jobPostId,
          },
        },
        create: {
          candidateId,
          jobPostId: context.jobPostId,
          overallScore: result.overallScore,
          breakdown: buildScoreBreakdown(result),
          rationale: result.overallRationale,
          flagged: result.flagged,
          flagReason: result.flagReason,
        },
        update: {
          overallScore: result.overallScore,
          breakdown: buildScoreBreakdown(result),
          rationale: result.overallRationale,
          flagged: result.flagged,
          flagReason: result.flagReason,
          scoredAt: new Date(),
        },
      });

      // A re-score of someone already shortlisted, at interview and so on puts
      // them back where a person left them. Validated rather than trusted: the
      // value arrives in an event payload, and only a decision status may be
      // written from one.
      await prisma.candidate.updateMany({
        where: { id: candidateId, orgId },
        data: {
          status: isDecisionStatus(restoreStatus) ? restoreStatus : "SCORED",
        },
      });
    });

    logger.info(
      `[score-candidate] ${candidateId} scored ${result.overallScore}/100 (mandatory ${result.mandatoryPassed ? "passed" : "failed"}${result.flagged ? ", flagged" : ""})`,
    );

    return {
      status: "SCORED",
      overallScore: result.overallScore,
      mandatoryPassed: result.mandatoryPassed,
      flagged: result.flagged,
      estimatedCostUsd: outcome.usage?.estimatedCostUsd ?? null,
    };
  },
);

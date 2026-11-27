"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";

import { FileText, Flag, Inbox, Mail } from "lucide-react";
import { toast } from "sonner";

import { getResumeUrlAction } from "@/app/(dashboard)/dashboard/candidate-actions";
import type { JobPostStatus } from "@prisma/client";
import { CandidateDetailSheet } from "@/components/dashboard/candidate-detail-sheet";
import { setCandidateReadAction } from "@/app/(dashboard)/dashboard/candidate-actions";
import { CandidateFilterBar } from "@/components/dashboard/candidate-filters";
import {
  ResumeDownloadDialog,
  type DownloadTarget,
  type ProfileAccess,
} from "@/components/dashboard/resume-download-dialog";
import { SelectionBar } from "@/components/dashboard/selection-bar";
import { CandidateStatusPill } from "@/components/dashboard/status-pill";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { JobPostCandidate } from "@/lib/candidates";
import {
  SCORE_BAND_BADGE_CLASSES,
  SCORE_BAND_LABELS,
  getScoreBand,
} from "@/lib/score";
import { cn, formatDate } from "@/lib/utils";
import { sourceLabel } from "@/lib/validations/application-form";

/**
 * Candidates assigned to a job post.
 *
 * Every column here reflects what the database actually holds today. Score,
 * nationality and university are null until extraction and scoring exist, and
 * they render as explicit "pending" states rather than dashes that could pass
 * for real absent values — a recruiter should be able to tell "we do not know
 * yet" from "this candidate has none".
 */

/** Shared placeholder for a field no pipeline has filled in yet. */
function Pending({ label = "Pending extraction" }: { label?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="cursor-default text-xs text-muted-foreground/70 italic">
          —
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function CandidateTable({
  candidates,
  universities,
  nationalities,
  sources,
  totalCount,
  canDecide,
  jobPost,
  profileAccess,
}: {
  candidates: JobPostCandidate[];
  universities: string[];
  nationalities: string[];
  sources: string[];
  /** Unfiltered count, for the "showing X of Y" line. */
  totalCount: number;
  /**
   * Whether this member may shortlist or reject. False for VIEWER, who can
   * read every score but must not change a hiring decision — the property that
   * makes inviting the whole hiring panel safe.
   */
  canDecide: boolean;
  /** The post being viewed; the sheet offers to close it after a hire. */
  jobPost: { id: string; status: JobPostStatus };
  /** Whether the formatted (branded) profile can be downloaded. */
  profileAccess: ProfileAccess;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  /**
   * Candidates marked read in this session, on top of what the server sent.
   *
   * Held locally so the dot clears the instant the sheet opens. The action
   * deliberately does not revalidate — re-rendering the whole table on every
   * open would make the click feel slow for a change that moves one dot — so
   * this is what keeps the screen honest until the next navigation.
   */
  const [readNow, setReadNow] = useState<Set<string>>(new Set());

  /**
   * Opens a candidate and records that someone looked.
   *
   * Marking read is not permission-gated: reading is the one thing every role
   * can do, so a viewer opening a candidate has to clear it from the queue
   * like anyone else. Fire-and-forget — a failed write is a stale dot, not
   * something worth interrupting the reader with.
   */
  function open(candidateId: string, alreadyRead: boolean) {
    setSelectedId(candidateId);
    if (alreadyRead) return;

    setReadNow((current) => new Set(current).add(candidateId));
    void setCandidateReadAction(candidateId, true);
  }
  const [query, setQuery] = useState("");
  const [pending, startTransition] = useTransition();

  // Name/email search stays client-side; every other filter is applied in SQL.
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle === "") return candidates;
    return candidates.filter(
      (candidate) =>
        candidate.name?.toLowerCase().includes(needle) ||
        candidate.email?.toLowerCase().includes(needle),
    );
  }, [candidates, query]);

  const selected = candidates.find((c) => c.id === selectedId) ?? null;

  /** What the download dialog is open for: one candidate or the selection. */
  const [downloadTarget, setDownloadTarget] = useState<DownloadTarget | null>(
    null,
  );

  /**
   * Ticked candidates, for bulk download. Ids only; anything filtered out of
   * view is dropped from the effective selection below rather than silently
   * downloaded — the ZIP must match what the recruiter can see ticked.
   */
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const selection = visible.filter((c) => checked.has(c.id));
  const allVisibleChecked =
    visible.length > 0 && selection.length === visible.length;

  function toggle(candidateId: string, on: boolean) {
    setChecked((current) => {
      const next = new Set(current);
      if (on) next.add(candidateId);
      else next.delete(candidateId);
      return next;
    });
  }

  function toggleAll(on: boolean) {
    setChecked(on ? new Set(visible.map((c) => c.id)) : new Set());
  }

  function asDownload(candidate: JobPostCandidate) {
    return {
      id: candidate.id,
      name: candidate.extracted?.fullName ?? candidate.name,
      extracted: candidate.extracted !== null,
    };
  }

  function downloadOne(candidateId: string) {
    const candidate = candidates.find((c) => c.id === candidateId);
    if (candidate) {
      setDownloadTarget({ kind: "single", candidate: asDownload(candidate) });
    }
  }

  function openResume(candidateId: string) {
    startTransition(async () => {
      const result = await getResumeUrlAction(candidateId);
      if (!result.ok) {
        toast.error("Could not open resume", { description: result.error });
        return;
      }
      window.open(result.data, "_blank", "noopener,noreferrer");
    });
  }

  if (totalCount === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-16 text-center">
        <Inbox className="size-8 text-muted-foreground/60" />
        <div>
          <p className="text-sm font-medium">No candidates assigned yet</p>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            Resumes forwarded to your inbox alias arrive unassigned. Route them
            to this role from the Inbox.
          </p>
        </div>
        <Button asChild size="sm" variant="outline">
          <Link href="/dashboard/inbox">Go to Inbox</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <CandidateFilterBar
        universities={universities}
        nationalities={nationalities}
        sources={sources}
        resultCount={visible.length}
        totalCount={totalCount}
        query={query}
        onQueryChange={setQuery}
      />

      <SelectionBar
        count={selection.length}
        onDownload={() =>
          setDownloadTarget({
            kind: "bulk",
            candidates: selection.map(asDownload),
          })
        }
        onClear={() => toggleAll(false)}
      />

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-8 pr-0">
                  <Checkbox
                    aria-label="Select all candidates shown"
                    checked={
                      allVisibleChecked
                        ? true
                        : selection.length > 0
                          ? "indeterminate"
                          : false
                    }
                    onCheckedChange={(value) => toggleAll(value === true)}
                  />
                </TableHead>
                {/* Unread dot. No label — the marker is decorative and the
                    state is announced in each row's aria-label. */}
                <TableHead className="w-6 pr-0">
                  <span className="sr-only">Opened</span>
                </TableHead>
                <TableHead className="w-23">Score</TableHead>
                <TableHead className="min-w-55">Candidate</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="min-w-40">Resume</TableHead>
                <TableHead>Nationality</TableHead>
                <TableHead className="min-w-40">University</TableHead>
                <TableHead className="text-center">Referral</TableHead>
                <TableHead className="text-right">Received</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={10} className="py-14 text-center">
                    <p className="text-sm font-medium">
                      No candidates match these filters
                    </p>
                    <p className="text-sm text-muted-foreground">
                      Try widening the score threshold or clearing a filter.
                    </p>
                  </TableCell>
                </TableRow>
              ) : null}
              {visible.map((candidate) => (
                <TableRow
                  key={candidate.id}
                  tabIndex={0}
                  role="button"
                  aria-label={`Open details for ${candidate.name ?? "candidate"}${
                    candidate.readAt === null && !readNow.has(candidate.id)
                      ? " (not opened yet)"
                      : ""
                  }`}
                  onClick={() =>
                    open(
                      candidate.id,
                      candidate.readAt !== null || readNow.has(candidate.id),
                    )
                  }
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      open(
                        candidate.id,
                        candidate.readAt !== null || readNow.has(candidate.id),
                      );
                    }
                  }}
                  className={cn(
                    "cursor-pointer transition-colors",
                    "focus-visible:bg-accent focus-visible:outline-none",
                    selectedId === candidate.id && "bg-accent/60",
                  )}
                >
                  {/* Its own click target: ticking must not open the sheet. */}
                  <TableCell
                    className="w-8 pr-0"
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    <Checkbox
                      aria-label={`Select ${candidate.name ?? "candidate"}`}
                      checked={checked.has(candidate.id)}
                      onCheckedChange={(value) =>
                        toggle(candidate.id, value === true)
                      }
                    />
                  </TableCell>
                  {/* Unread marker. A dot rather than bold text: the row
                      already carries a score badge and a status pill, and
                      re-weighting the whole row for this would compete with
                      both. Purely decorative — the accessible name is on the
                      row's aria-label. */}
                  <TableCell className="w-6 pr-0">
                    {candidate.readAt === null && !readNow.has(candidate.id) ? (
                      <span
                        aria-hidden
                        title="Not opened yet"
                        className="block size-2 rounded-full bg-brand"
                      />
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {candidate.score === null ? (
                      <Badge
                        variant="outline"
                        className="text-[10px] font-normal text-muted-foreground"
                      >
                        Not scored
                      </Badge>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Badge
                              variant="outline"
                              className={cn(
                                "font-semibold tabular-nums",
                                SCORE_BAND_BADGE_CLASSES[
                                  getScoreBand(candidate.score)
                                ],
                              )}
                            >
                              {candidate.score}
                              <span className="font-normal opacity-70">
                                /100
                              </span>
                            </Badge>
                          </TooltipTrigger>
                          <TooltipContent>
                            {SCORE_BAND_LABELS[getScoreBand(candidate.score)]}
                            {candidate.mandatoryPassed === false
                              ? " — a mandatory requirement is unmet"
                              : ""}
                          </TooltipContent>
                        </Tooltip>
                        {candidate.flagged ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Flag className="size-3.5 shrink-0 text-warning" />
                            </TooltipTrigger>
                            <TooltipContent className="max-w-xs">
                              {candidate.flagReason ?? "Needs a human look"}
                            </TooltipContent>
                          </Tooltip>
                        ) : null}
                      </div>
                    )}
                  </TableCell>

                  <TableCell>
                    <div className="font-medium">
                      {candidate.name ?? (
                        <span className="text-muted-foreground italic">
                          Unknown sender
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Mail className="size-3 shrink-0" />
                      <span className="truncate">
                        {candidate.email ?? "no address"}
                      </span>
                    </div>
                    {candidate.source && candidate.source !== "email" ? (
                      <span className="text-[10px] text-muted-foreground/70">
                        via {sourceLabel(candidate.source)}
                      </span>
                    ) : !candidate.extracted ? (
                      <span className="text-[10px] text-muted-foreground/70">
                        from email sender
                      </span>
                    ) : null}
                  </TableCell>

                  <TableCell>
                    <CandidateStatusPill status={candidate.status} />
                  </TableCell>

                  <TableCell onClick={(event) => event.stopPropagation()}>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 max-w-full justify-start px-1.5 text-xs"
                      disabled={pending}
                      onClick={() => downloadOne(candidate.id)}
                    >
                      <FileText className="size-3.5 shrink-0" />
                      <span className="truncate">
                        {candidate.resumeFilename}
                      </span>
                    </Button>
                  </TableCell>

                  <TableCell className="text-muted-foreground">
                    {candidate.nationality ??
                      (candidate.extracted ? (
                        <Pending label="Not stated on the resume" />
                      ) : (
                        <Pending />
                      ))}
                  </TableCell>

                  <TableCell className="max-w-48 truncate text-muted-foreground">
                    {candidate.extracted?.university ??
                      (candidate.extracted ? (
                        <Pending label="Not stated on the resume" />
                      ) : (
                        <Pending />
                      ))}
                  </TableCell>

                  <TableCell className="text-center">
                    {candidate.referral ? (
                      <Badge
                        variant="outline"
                        className="border-brand/25 bg-brand/10 text-brand"
                      >
                        Yes
                      </Badge>
                    ) : (
                      <Pending label="Referrals are recorded manually; none for this candidate" />
                    )}
                  </TableCell>

                  <TableCell className="text-right text-muted-foreground tabular-nums">
                    {formatDate(candidate.ingestedAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>

      <CandidateDetailSheet
        canDecide={canDecide}
        jobPost={jobPost}
        candidate={selected}
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
        onOpenResume={downloadOne}
        resumePending={pending}
      />

      <ResumeDownloadDialog
        target={downloadTarget}
        access={profileAccess}
        onOpenOriginal={openResume}
        onOpenChange={(open) => {
          if (!open) setDownloadTarget(null);
        }}
        onDownloaded={() => toggleAll(false)}
      />
    </div>
  );
}

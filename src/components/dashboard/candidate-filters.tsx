"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { Flag, Search, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DECISION_LABELS, DECISION_STATUSES } from "@/lib/hiring-stage";
import { SCORE_FILTER_OPTIONS } from "@/lib/score";
import { sourceLabel } from "@/lib/validations/application-form";
import { cn, pluralize } from "@/lib/utils";

/**
 * The candidate filter bar, now backed by real data.
 *
 * State lives in the URL rather than in component state: the filtering happens
 * in SQL on the server, so the URL is what the query reads. That also makes a
 * filtered view shareable and survivable across a refresh.
 *
 * Search is the one exception — it filters names and emails client-side,
 * because a `LIKE` across two columns per keystroke is not worth a round trip
 * at this scale.
 */

/** Radix Select disallows an empty-string value. */
export const ANY = "all";

export function CandidateFilterBar({
  universities,
  nationalities,
  sources,
  resultCount,
  totalCount,
  query,
  onQueryChange,
}: {
  universities: string[];
  nationalities: string[];
  /** Distinct `Candidate.source` values on this job. */
  sources: string[];
  resultCount: number;
  totalCount: number;
  query: string;
  onQueryChange: (value: string) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const minScore = searchParams.get("minScore") ?? "0";
  const university = searchParams.get("university") ?? ANY;
  const nationality = searchParams.get("nationality") ?? ANY;
  const referralOnly = searchParams.get("referral") === "1";
  const flaggedOnly = searchParams.get("flagged") === "1";
  const unreadOnly = searchParams.get("unread") === "1";
  const decision = searchParams.get("decision") ?? ANY;
  const source = searchParams.get("source") ?? ANY;

  const hasServerFilter =
    source !== ANY ||
    minScore !== "0" ||
    university !== ANY ||
    nationality !== ANY ||
    referralOnly ||
    flaggedOnly ||
    unreadOnly ||
    decision !== ANY;

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(searchParams.toString());
    if (value === null || value === "" || value === "0" || value === ANY) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    startTransition(() => {
      router.replace(next.size ? `${pathname}?${next}` : pathname, {
        scroll: false,
      });
    });
  }

  function clearAll() {
    onQueryChange("");
    startTransition(() => router.replace(pathname, { scroll: false }));
  }

  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-card p-3 shadow-xs transition-opacity",
        pending && "opacity-60",
      )}
    >
      {/* One row only on very wide screens. Below that the search keeps its
          own full-width row: squeezed beside four or five selects it once
          collapsed to zero width, leaving its icon on top of "Any score". */}
      <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center">
        <div className="relative min-w-0 flex-1 2xl:min-w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Search name or email"
            aria-label="Search candidates"
            className="pl-8"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] 2xl:flex 2xl:items-center">
          <Select
            value={minScore}
            onValueChange={(value) => setParam("minScore", value)}
          >
            <SelectTrigger
              className="w-full 2xl:w-40"
              aria-label="Minimum score"
            >
              <SelectValue placeholder="Any score" />
            </SelectTrigger>
            <SelectContent>
              {SCORE_FILTER_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* The human decision, kept next to the score filter because the two
              answer adjacent questions: what the model thought, and what a
              person concluded. "Not yet decided" is the working queue. */}
          <Select
            value={decision}
            onValueChange={(value) => setParam("decision", value)}
          >
            <SelectTrigger
              className="w-full 2xl:w-44"
              aria-label="Hiring decision"
            >
              <SelectValue placeholder="Any decision" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any decision</SelectItem>
              {DECISION_STATUSES.map((status) => (
                <SelectItem key={status} value={status}>
                  {DECISION_LABELS[status]}
                </SelectItem>
              ))}
              <SelectItem value="undecided">Not yet decided</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={university}
            onValueChange={(value) => setParam("university", value)}
          >
            <SelectTrigger className="w-full 2xl:w-52" aria-label="University">
              <SelectValue placeholder="Any university" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any university</SelectItem>
              {universities.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={nationality}
            onValueChange={(value) => setParam("nationality", value)}
          >
            <SelectTrigger className="w-full 2xl:w-44" aria-label="Nationality">
              <SelectValue placeholder="Any nationality" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any nationality</SelectItem>
              {nationalities.map((name) => (
                <SelectItem key={name} value={name}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Only once there is more than one source to choose between. */}
          {sources.length > 1 ? (
            <Select
              value={source}
              onValueChange={(value) => setParam("source", value)}
            >
              <SelectTrigger className="w-full 2xl:w-40" aria-label="Source">
                <SelectValue placeholder="Any source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Any source</SelectItem>
                {sources.map((value) => (
                  <SelectItem key={value} value={value}>
                    {sourceLabel(value)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Checkbox
              id="referral-only"
              checked={referralOnly}
              onCheckedChange={(checked) =>
                setParam("referral", checked === true ? "1" : null)
              }
            />
            <Label htmlFor="referral-only" className="text-sm font-normal">
              Referrals only
            </Label>
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="flagged-only"
              checked={flaggedOnly}
              onCheckedChange={(checked) =>
                setParam("flagged", checked === true ? "1" : null)
              }
            />
            <Label
              htmlFor="flagged-only"
              className="flex items-center gap-1 text-sm font-normal"
            >
              <Flag className="size-3 text-warning" />
              Flagged
            </Label>
          </div>

          <div className="flex items-center gap-2">
            <Checkbox
              id="unread-only"
              checked={unreadOnly}
              onCheckedChange={(checked) =>
                setParam("unread", checked === true ? "1" : null)
              }
            />
            <Label
              htmlFor="unread-only"
              className="flex items-center gap-1 text-sm font-normal"
            >
              <span aria-hidden className="size-2 rounded-full bg-brand" />
              Unopened
            </Label>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <p className="text-xs text-muted-foreground tabular-nums">
          Showing {resultCount} of {totalCount}{" "}
          {pluralize(totalCount, "candidate")}
          {minScore !== "0" ? (
            <span className="ml-1">· unscored candidates are excluded</span>
          ) : null}
        </p>
        {hasServerFilter || query !== "" ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={clearAll}
          >
            <X className="size-3.5" />
            Clear filters
          </Button>
        ) : null}
      </div>
    </div>
  );
}

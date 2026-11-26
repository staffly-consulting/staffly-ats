"use client";

import { Download, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { BULK_DOWNLOAD_LIMIT } from "@/lib/validations/profile-export";

/**
 * Shown above the candidate table while any rows are ticked.
 *
 * English like the rest of the candidate table, which predates the message
 * catalogue.
 */
export function SelectionBar({
  count,
  onDownload,
  onClear,
}: {
  count: number;
  onDownload: () => void;
  onClear: () => void;
}) {
  if (count === 0) return null;
  const tooMany = count > BULK_DOWNLOAD_LIMIT;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-brand/25 bg-brand/5 px-3 py-2 text-sm">
      <span className="font-medium tabular-nums">{count} selected</span>
      {tooMany ? (
        <span className="text-xs text-warning">
          Up to {BULK_DOWNLOAD_LIMIT} per download. Untick a few.
        </span>
      ) : null}
      <div className="ml-auto flex items-center gap-1.5">
        <Button size="sm" disabled={tooMany} onClick={onDownload}>
          <Download className="size-4" />
          Download
        </Button>
        <Button size="sm" variant="ghost" onClick={onClear}>
          <X className="size-4" />
          Clear
        </Button>
      </div>
    </div>
  );
}

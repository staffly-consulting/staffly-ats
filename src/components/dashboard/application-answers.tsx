import { CircleCheck, CircleX, ClipboardList } from "lucide-react";

import {
  describeRequirement,
  evaluateKnockout,
  formatAnswer,
  sourceLabel,
  type StoredAnswer,
} from "@/lib/validations/application-form";

function display(answer: StoredAnswer): React.ReactNode {
  const { value } = answer;
  if (value === null || value === "") return <span className="text-muted-foreground">—</span>;
  if (typeof value === "boolean" || Array.isArray(value)) return formatAnswer(value);
  // Validated as http(s) on submission; re-checked here because this renders
  // a clickable link from applicant input.
  if (answer.type === "url" && /^https?:\/\//i.test(String(value))) {
    return (
      <a
        href={String(value)}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="break-all text-brand underline underline-offset-2"
      >
        {String(value)}
      </a>
    );
  }
  return String(value);
}

/**
 * What the applicant answered on the apply form, labelled as they saw it —
 * the labels are stored with the answers, so later form edits do not change
 * this. Renders nothing for emailed candidates.
 */
export function ApplicationAnswers({
  source,
  answers,
}: {
  source: string | null;
  answers: StoredAnswer[];
}) {
  if (!source || source === "email") return null;

  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <ClipboardList className="size-4 text-brand" />
        Application
        <span className="text-xs font-normal text-muted-foreground">
          via {sourceLabel(source)}
        </span>
      </h3>
      {answers.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Applied through the apply link with no extra questions.
        </p>
      ) : (
        <dl className="space-y-2.5">
          {answers.map((answer) => {
            // The requirement as it stood when they applied (snapshotted).
            const met = answer.knockout
              ? evaluateKnockout(answer.knockout, answer.value)
              : null;
            return (
              <div key={answer.fieldId} className="space-y-0.5">
                <dt className="text-xs text-muted-foreground">{answer.label}</dt>
                <dd className="text-sm whitespace-pre-line">{display(answer)}</dd>
                {answer.knockout ? (
                  <dd
                    className={
                      met
                        ? "flex items-center gap-1 text-xs text-success"
                        : "flex items-center gap-1 text-xs text-danger"
                    }
                  >
                    {met ? (
                      <CircleCheck className="size-3.5" />
                    ) : (
                      <CircleX className="size-3.5" />
                    )}
                    {met ? "Meets the requirement" : "Does not meet the requirement"}{" "}
                    ({describeRequirement(answer.knockout)})
                  </dd>
                ) : null}
              </div>
            );
          })}
        </dl>
      )}
    </section>
  );
}

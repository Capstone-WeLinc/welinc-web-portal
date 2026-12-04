import { ExternalLink } from 'lucide-react';
import { useSystemsCatalog } from '../useCatalogs';
import {
  CHECKING_LINE,
  FAILED_LINE,
  jobLink,
  jobsLine,
  statusWord,
  uncheckedLine,
  type OpenWorkCheck,
} from './openWork';

/**
 * AC-8, AC-9, AC-12: the open jobs part of a close account dialog, under its own text. It sits
 * outside `AlertDialogDescription`, which is a paragraph. Nothing for `none` (AC-10).
 */
export function OpenJobs({ check }: { check: OpenWorkCheck }) {
  const catalog = useSystemsCatalog();
  if (check.kind === 'none') return null;
  if (check.kind === 'checking') {
    return (
      <p role="status" className="text-small text-muted-foreground">
        {CHECKING_LINE}
      </p>
    );
  }
  const unchecked = uncheckedLine(check.unchecked);
  if (check.kind === 'failed') {
    return (
      <div role="status" className="flex flex-col gap-1">
        <p className="text-body font-semibold text-foreground">{FAILED_LINE}</p>
        {unchecked && <p className="text-small text-muted-foreground">{unchecked}</p>}
      </div>
    );
  }
  const webAddress = catalog?.find((s) => s.code === 'VRMS')?.webAddress;
  return (
    <div role="status" className="flex min-w-0 flex-col gap-2">
      <p className="text-body font-semibold text-foreground">{jobsLine(check.total)}</p>
      <ul
        aria-label="Open repair jobs"
        className="max-h-48 overflow-y-auto rounded-lg border border-border"
        tabIndex={0}
      >
        {check.jobs.map((job) => {
          const href = jobLink(webAddress, check.canOpen, job.id);
          return (
            <li
              key={job.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-divider px-3 py-2 last:border-b-0"
            >
              <span className="text-small font-semibold text-foreground tabular-nums">{job.number}</span>
              <span className="text-small text-foreground">{job.plate}</span>
              <span className="text-caption font-normal text-muted-foreground">{statusWord(job.status)}</span>
              {href && (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-auto inline-flex items-center gap-1 rounded-sm text-small font-semibold text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span aria-hidden="true">Open in VRMS</span>
                  <span className="sr-only">Open {job.number} in VRMS (opens in a new tab)</span>
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                </a>
              )}
            </li>
          );
        })}
      </ul>
      {unchecked && <p className="text-small text-muted-foreground">{unchecked}</p>}
    </div>
  );
}

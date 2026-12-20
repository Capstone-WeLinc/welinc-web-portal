import { systemLabel } from '@/lib/systemLabel';
import type { SystemCode } from '@/lib/admin';
import type { OpenJob, OpenJobStatus, OpenWork } from '@/lib/adminApi';

/**
 * Suite spec 0021, AC-8 to AC-12: what a close account dialog says about the person's open jobs.
 * - `checking`: the read hasn't answered yet; the confirm button waits (AC-7)
 * - `none`: today's dialog (AC-10, and AC-9 for someone with no VRMS role)
 * - `jobs`: the list and an "anyway" button (AC-8)
 * - `failed`: VRMS or the read failed for someone with a VRMS role; an "anyway" button (AC-9)
 */
export type OpenWorkCheck =
  | { kind: 'checking' }
  | { kind: 'none' }
  | {
      kind: 'jobs';
      jobs: OpenJob[];
      total: number;
      canOpen: boolean;
      unchecked: SystemCode[];
    }
  | { kind: 'failed'; unchecked: SystemCode[] };

/** The systems whose jobs nobody asked about (AC-12): VMMS and BMS today. */
function uncheckedOf(answer: OpenWork): SystemCode[] {
  return answer.systems.filter((s) => s.status === 'NOT_CHECKED').map((s) => s.system);
}

/**
 * The dialog state from the read's answer, or `null` when the read itself failed. `heldSystems`
 * are the person's systems as the page knows them, for a failed read (AC-9).
 */
export function openWorkCheck(answer: OpenWork | null, heldSystems: readonly SystemCode[]): OpenWorkCheck {
  if (answer === null) {
    return heldSystems.includes('VRMS')
      ? { kind: 'failed', unchecked: heldSystems.filter((s) => s !== 'VRMS') }
      : { kind: 'none' };
  }
  const vrms = answer.systems.find((s) => s.system === 'VRMS');
  if (!vrms) return { kind: 'none' };
  if (vrms.status !== 'CHECKED') return { kind: 'failed', unchecked: uncheckedOf(answer) };
  const jobs = vrms.jobs ?? [];
  if (jobs.length === 0) return { kind: 'none' };
  return {
    kind: 'jobs',
    jobs,
    total: vrms.total ?? jobs.length,
    canOpen: vrms.canOpen,
    unchecked: uncheckedOf(answer),
  };
}

/** True when the confirm button reads "… anyway" (AC-8, AC-9). */
export function goesAnyway(check: OpenWorkCheck): boolean {
  return check.kind === 'jobs' || check.kind === 'failed';
}

/** AC-8: "They have 1 open repair job." or "They have 3 open repair jobs." */
export function jobsLine(total: number): string {
  return `They have ${total} open repair ${total === 1 ? 'job' : 'jobs'}.`;
}

export const FAILED_LINE = "We couldn't check their open jobs.";
export const CHECKING_LINE = 'Checking their open jobs…';

/** AC-12: "VMMS and BMS jobs aren't checked.", naming only the systems they have; null for none. */
export function uncheckedLine(systems: readonly SystemCode[]): string | null {
  if (systems.length === 0) return null;
  const labels = systems.map(systemLabel);
  const names = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
  return `${names} jobs aren't checked.`;
}

const STATUS_WORDS: Record<OpenJobStatus, string> = {
  OPEN: 'Open',
  ASSIGNED: 'Assigned',
  IN_PROGRESS: 'In progress',
  ON_HOLD: 'On hold',
};

/** AC-8: the job status words; an unknown code shows as sent. */
export function statusWord(status: string): string {
  return STATUS_WORDS[status as OpenJobStatus] ?? status;
}

/** AC-8, AC-11: the job in VRMS, or null with no web address or no right to open it. */
export function jobLink(webAddress: string | null | undefined, canOpen: boolean, id: string): string | null {
  if (!canOpen || !webAddress) return null;
  return `${webAddress.replace(/\/+$/, '')}/repairs/${encodeURIComponent(id)}`;
}

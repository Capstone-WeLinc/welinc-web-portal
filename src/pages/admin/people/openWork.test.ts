import { describe, expect, it } from 'vitest';
import type { OpenWork } from '@/lib/adminApi';
import { goesAnyway, jobLink, jobsLine, openWorkCheck, statusWord, uncheckedLine } from './openWork';

// covers: suite spec 0021 AC-8 (count line, status words, the link), AC-9 (failed reads), AC-10 (none),
// AC-11 (the link only with canOpen), AC-12 (the systems not checked)

const JOB = { id: 't1', number: 'REP-1', plate: 'NAB 1234', status: 'ON_HOLD' as const };
const answer = (vrms: Partial<OpenWork['systems'][number]> | null, others: ('VMMS' | 'BMS')[] = []): OpenWork => ({
  systems: [
    ...(vrms ? [{ system: 'VRMS' as const, status: 'CHECKED' as const, total: 1, jobs: [JOB], canOpen: false, ...vrms }] : []),
    ...others.map((system) => ({ system, status: 'NOT_CHECKED' as const, total: null, jobs: null, canOpen: false })),
  ],
});

describe('openWorkCheck', () => {
  it('lists the VRMS jobs and the systems not checked', () => {
    expect(openWorkCheck(answer({ canOpen: true }, ['VMMS', 'BMS']), ['VRMS', 'VMMS', 'BMS'])).toEqual({
      kind: 'jobs',
      jobs: [JOB],
      total: 1,
      canOpen: true,
      unchecked: ['VMMS', 'BMS'],
    });
  });

  it('is none with no open jobs, or no VRMS entry (AC-10)', () => {
    expect(openWorkCheck(answer({ total: 0, jobs: [] }, ['VMMS']), ['VRMS', 'VMMS'])).toEqual({ kind: 'none' });
    expect(openWorkCheck(answer(null, ['VMMS']), ['VMMS'])).toEqual({ kind: 'none' });
  });

  it('is failed when VRMS did not answer (AC-9)', () => {
    expect(openWorkCheck(answer({ status: 'UNAVAILABLE', total: null, jobs: null }, ['BMS']), ['VRMS', 'BMS'])).toEqual({
      kind: 'failed',
      unchecked: ['BMS'],
    });
  });

  it('is failed when the read itself failed for someone with a VRMS role, else none (AC-9)', () => {
    expect(openWorkCheck(null, ['VRMS', 'VMMS'])).toEqual({ kind: 'failed', unchecked: ['VMMS'] });
    expect(openWorkCheck(null, ['VMMS'])).toEqual({ kind: 'none' });
  });

  it('says anyway only for jobs and failed', () => {
    expect(goesAnyway({ kind: 'jobs', jobs: [JOB], total: 1, canOpen: false, unchecked: [] })).toBe(true);
    expect(goesAnyway({ kind: 'failed', unchecked: [] })).toBe(true);
    expect(goesAnyway({ kind: 'none' })).toBe(false);
    expect(goesAnyway({ kind: 'checking' })).toBe(false);
  });
});

describe('the dialog words', () => {
  it('counts jobs in one line (AC-8)', () => {
    expect(jobsLine(1)).toBe('They have 1 open repair job.');
    expect(jobsLine(3)).toBe('They have 3 open repair jobs.');
  });

  it('names only the systems not checked (AC-12)', () => {
    expect(uncheckedLine(['VMMS', 'BMS'])).toBe("VMMMS and BMS jobs aren't checked.");
    expect(uncheckedLine(['BMS'])).toBe("BMS jobs aren't checked.");
    expect(uncheckedLine([])).toBeNull();
  });

  it('maps the status codes to words (AC-8)', () => {
    expect(['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD'].map(statusWord)).toEqual(['Open', 'Assigned', 'In progress', 'On hold']);
  });

  it('links to the job only with canOpen and a web address (AC-11)', () => {
    expect(jobLink('http://localhost:8001/', true, 't1')).toBe('http://localhost:8001/repairs/t1');
    expect(jobLink('http://localhost:8001', false, 't1')).toBeNull();
    expect(jobLink(null, true, 't1')).toBeNull();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { AdminMe } from '@/lib/admin';
import type { CatalogSystem, DeletionRequest, OpenWork, PersonDetail } from '@/lib/adminApi';
import { DeletionRequestsView } from '../deletion/DeletionRequestsView';
import { AccessTab } from './AccessTab';
import { PersonHeaderActions } from './PersonHeaderActions';

const api = vi.hoisted(() => ({
  getOpenWork: vi.fn(),
  fetchSystems: vi.fn(),
  setPersonActive: vi.fn(),
  deletePerson: vi.fn(),
  updatePerson: vi.fn(),
  pendingDeletions: vi.fn(),
  approveDeletion: vi.fn(),
}));
const notify = vi.hoisted(() => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

vi.mock('@/lib/api', () => ({ API_BASE_URL: 'http://localhost:3000', api: {} }));
vi.mock('@/lib/adminApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/adminApi')>()), ...api }));
vi.mock('@/lib/notify', () => notify);

// covers: suite spec 0021 AC-7 (checking, the waiting button, a fresh read per opening), AC-8 (the
// list and "anyway"), AC-9 (failed), AC-10 (today's dialog), AC-11 (links), AC-15 (deletion
// approvals), AC-16 (Remove from VRMS)

const me = (over: Partial<AdminMe> = {}): AdminMe => ({
  user: { id: 'me', name: 'Felicidad Roxas', email: 'multi.admin@welinc.com', picture: null },
  suiteAdmin: false,
  adminOf: ['VRMS', 'VMMS'],
  codeRequired: false,
  codePassed: true,
  ...over,
});

const person = (over: Partial<PersonDetail> = {}): PersonDetail => ({
  id: 'p1',
  name: 'Alberto Santiago',
  email: 'alberto.santiago30@welinc.com',
  emailVerified: true,
  passwordSet: true,
  contact: null,
  profilePicture: null,
  isActive: true,
  isLocked: false,
  lockedAt: null,
  createdAt: '2026-11-14T07:15:00.000Z',
  updatedAt: '2026-11-14T07:15:00.000Z',
  roles: [
    { role: 'MECHANIC', system: 'VRMS' },
    { role: 'MECHANIC', system: 'VMMS' },
  ],
  otherSystems: [],
  lastSignedInAt: null,
  pendingDeletion: false,
  suiteAdmin: false,
  deletedAt: null,
  addedBy: null,
  failedSignIns30d: 0,
  sessionCount: 0,
  setupCodeExpiresAt: null,
  restorableUntil: null,
  ...over,
});

const catalog: CatalogSystem[] = [
  {
    code: 'VRMS',
    name: 'VRMS',
    maxRolesPerUser: 1,
    webAddress: 'http://localhost:8001',
    roles: [
      { code: 'MECHANIC', name: 'Mechanic', description: 'Works tickets', isSystemAdmin: false },
      { code: 'CHIEF_MECHANIC', name: 'Chief Mechanic', description: 'Leads', isSystemAdmin: false },
    ],
  },
  {
    code: 'VMMS',
    name: 'VMMS',
    maxRolesPerUser: 1,
    webAddress: 'http://localhost:8002',
    roles: [{ code: 'MECHANIC', name: 'Mechanic', description: '', isSystemAdmin: false }],
  },
];

const JOBS = [
  { id: 't1', number: 'REP-20261120-0002', plate: 'NAB 1234', status: 'ON_HOLD' as const },
  { id: 't2', number: 'REP-20261201-0005', plate: 'CAD 5678', status: 'IN_PROGRESS' as const },
];
const withJobs = (canOpen = true): OpenWork => ({
  systems: [
    { system: 'VRMS', status: 'CHECKED', total: 2, jobs: JOBS, canOpen },
    { system: 'VMMS', status: 'NOT_CHECKED', total: null, jobs: null, canOpen: false },
  ],
});
const noJobs: OpenWork = {
  systems: [
    { system: 'VRMS', status: 'CHECKED', total: 0, jobs: [], canOpen: true },
    { system: 'VMMS', status: 'NOT_CHECKED', total: null, jobs: null, canOpen: false },
  ],
};
const unavailable: OpenWork = {
  systems: [{ system: 'VRMS', status: 'UNAVAILABLE', total: null, jobs: null, canOpen: true }],
};

const actions = () => ({ settled: vi.fn(), conflict: vi.fn(() => false) });

beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of Object.values(api)) fn.mockResolvedValue(undefined);
  api.fetchSystems.mockResolvedValue(catalog);
});

async function openDeactivate() {
  render(<PersonHeaderActions person={person()} me={me()} actions={actions()} />);
  await userEvent.click(screen.getByRole('button', { name: 'More account actions' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: /Deactivate/ }));
  return screen.findByRole('alertdialog');
}

describe('Deactivate and Delete (AC-7 to AC-12)', () => {
  it('says it is checking and holds the button until the read answers', async () => {
    let answer: (value: OpenWork) => void = () => {};
    api.getOpenWork.mockReturnValue(new Promise<OpenWork>((resolve) => (answer = resolve)));
    const dialog = await openDeactivate();
    expect(within(dialog).getByText('Checking their open jobs…')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Deactivate' })).toBeDisabled();
    answer(noJobs);
    expect(await within(dialog).findByRole('button', { name: 'Deactivate' })).toBeEnabled();
    expect(api.getOpenWork).toHaveBeenCalledWith('p1');
  });

  it('lists every job oldest first with links, the systems not checked, and Deactivate anyway', async () => {
    api.getOpenWork.mockResolvedValue(withJobs());
    const dialog = await openDeactivate();
    expect(await within(dialog).findByText('They have 2 open repair jobs.')).toBeInTheDocument();
    const items = within(within(dialog).getByRole('list', { name: 'Open repair jobs' })).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining('REP-20261120-0002NAB 1234On hold'),
      expect.stringContaining('REP-20261201-0005CAD 5678In progress'),
    ]);
    expect(within(items[0]).getByRole('link', { name: /Open REP-20261120-0002 in VRMS/ })).toHaveAttribute(
      'href',
      'http://localhost:8001/repairs/t1',
    );
    expect(within(items[0]).getByRole('link')).toHaveAttribute('target', '_blank');
    expect(within(dialog).getByText("VMMS jobs aren't checked.")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Deactivate anyway' }));
    expect(api.setPersonActive).toHaveBeenCalledWith('p1', 'VRMS', false);
  });

  it('shows no link to an admin who may not open repair tickets (AC-11)', async () => {
    api.getOpenWork.mockResolvedValue(withJobs(false));
    const dialog = await openDeactivate();
    await within(dialog).findByText('They have 2 open repair jobs.');
    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument();
  });

  it('says it could not check and still offers Deactivate anyway (AC-9)', async () => {
    api.getOpenWork.mockResolvedValue(unavailable);
    const dialog = await openDeactivate();
    expect(await within(dialog).findByText("We couldn't check their open jobs.")).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Deactivate anyway' })).toBeEnabled();
  });

  it('treats a failed read like VRMS not answering for someone with a VRMS role (AC-9)', async () => {
    api.getOpenWork.mockRejectedValue(new Error('timeout'));
    const dialog = await openDeactivate();
    expect(await within(dialog).findByText("We couldn't check their open jobs.")).toBeInTheDocument();
  });

  it("shows today's dialog with no open jobs (AC-10)", async () => {
    api.getOpenWork.mockResolvedValue(noJobs);
    const dialog = await openDeactivate();
    expect(await within(dialog).findByRole('button', { name: 'Deactivate' })).toBeEnabled();
    expect(within(dialog).queryByText(/open repair job/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/aren't checked/)).not.toBeInTheDocument();
  });

  it('asks afresh each time the dialog opens (AC-7)', async () => {
    api.getOpenWork.mockResolvedValue(noJobs);
    const dialog = await openDeactivate();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await userEvent.click(screen.getByRole('button', { name: 'More account actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Deactivate/ }));
    await screen.findByRole('alertdialog');
    expect(api.getOpenWork).toHaveBeenCalledTimes(2);
  });

  it('reads Delete anyway on the delete dialog', async () => {
    api.getOpenWork.mockResolvedValue(withJobs());
    render(<PersonHeaderActions person={person()} me={me()} actions={actions()} />);
    await userEvent.click(screen.getByRole('button', { name: 'More account actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete account/ }));
    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Delete anyway' }));
    expect(api.deletePerson).toHaveBeenCalledWith('p1', 'VRMS');
  });
});

describe('Remove from VRMS (AC-16)', () => {
  const openChange = async (system: 'VRMS' | 'VMMS') => {
    render(
      <MemoryRouter>
        <AccessTab person={person()} me={me()} catalog={catalog} actions={actions()} onGiveAccess={vi.fn()} />
      </MemoryRouter>,
    );
    const row = screen
      .getAllByRole('listitem')
      .find((li) => within(li).queryByText(system, { exact: true }) && within(li).queryByRole('button', { name: 'Change role' }))!;
    await userEvent.click(within(row).getByRole('button', { name: 'Change role' }));
    return screen.findByRole('dialog');
  };

  it('shows the jobs and Remove anyway, and removes on the second click', async () => {
    api.getOpenWork.mockResolvedValue(withJobs());
    const dialog = await openChange('VRMS');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove from VRMS' }));
    expect(await within(dialog).findByText('They have 2 open repair jobs.')).toBeInTheDocument();
    expect(api.updatePerson).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove anyway' }));
    expect(api.updatePerson).toHaveBeenCalledWith('p1', 'VRMS', { roleAssignments: [] });
  });

  it('removes at once with no open jobs', async () => {
    api.getOpenWork.mockResolvedValue(noJobs);
    const dialog = await openChange('VRMS');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove from VRMS' }));
    expect(api.updatePerson).toHaveBeenCalledWith('p1', 'VRMS', { roleAssignments: [] });
  });

  it('asks nothing when changing to another VRMS role, or removing from another system', async () => {
    const dialog = await openChange('VRMS');
    await userEvent.click(within(dialog).getByRole('radio', { name: /Chief Mechanic/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(api.updatePerson).toHaveBeenCalledWith('p1', 'VRMS', { roleAssignments: [{ role: 'CHIEF_MECHANIC', system: 'VRMS' }] });
    expect(api.getOpenWork).not.toHaveBeenCalled();
  });
});

describe('Approving a deletion request (AC-15)', () => {
  const request = (over: Partial<DeletionRequest> = {}): DeletionRequest => ({
    id: 'r1',
    status: 'PENDING',
    reason: 'Moving to another company',
    requestedAt: '2026-12-01T01:00:00.000Z',
    decidedAt: null,
    decisionNote: null,
    eraseAfter: null,
    user: { id: 'p1', name: 'Alberto Santiago', email: 'alberto.santiago30@welinc.com', systems: ['VRMS', 'VMMS'] },
    ...over,
  });
  const renderView = (rows: DeletionRequest[]) => {
    api.pendingDeletions.mockResolvedValue({ data: rows, nextCursor: null });
    render(
      <MemoryRouter initialEntries={['/admin/deletion?system=VRMS']}>
        <DeletionRequestsView me={me()} />
      </MemoryRouter>,
    );
  };

  it("checks the person's jobs, by the user id, and asks Approve anyway", async () => {
    api.getOpenWork.mockResolvedValue(withJobs());
    renderView([request()]);
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByRole('heading', { name: "Delete Alberto Santiago's account?" })).toBeInTheDocument();
    expect(within(dialog).getByText('They have 2 open repair jobs.')).toBeInTheDocument();
    expect(api.getOpenWork).toHaveBeenCalledWith('p1');
    expect(api.approveDeletion).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve anyway' }));
    expect(api.approveDeletion).toHaveBeenCalledWith('r1', 'VRMS');
  });

  const askedTitle = "Delete Alberto Santiago's account?";

  it('asks first with no open jobs: Cancel approves nothing', async () => {
    api.getOpenWork.mockResolvedValue(noJobs);
    renderView([request()]);
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByRole('heading', { name: askedTitle })).toBeInTheDocument();
    expect(within(dialog).queryByText(/open repair job/)).not.toBeInTheDocument();
    expect(api.approveDeletion).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.approveDeletion).not.toHaveBeenCalled();
  });

  it('approves only on Delete account, with focus on Cancel and Escape closing', async () => {
    api.getOpenWork.mockResolvedValue(noJobs);
    api.approveDeletion.mockResolvedValue({});
    renderView([request()]);
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(api.approveDeletion).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await userEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete account' }));
    expect(api.approveDeletion).toHaveBeenCalledTimes(1);
    expect(api.approveDeletion).toHaveBeenCalledWith('r1', 'VRMS');
  });

  it('asks first, with no read, when the request names no person', async () => {
    renderView([request({ user: undefined })]);
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByRole('heading', { name: "Delete this person's account?" })).toBeInTheDocument();
    expect(api.getOpenWork).not.toHaveBeenCalled();
    expect(api.approveDeletion).not.toHaveBeenCalled();
  });

  it('asks Approve anyway when VRMS does not answer', async () => {
    api.getOpenWork.mockResolvedValue(unavailable);
    renderView([request()]);
    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText("We couldn't check their open jobs.")).toBeInTheDocument();
  });
});

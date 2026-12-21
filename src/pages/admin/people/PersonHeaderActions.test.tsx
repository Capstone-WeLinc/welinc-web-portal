import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminMe } from '@/lib/admin';
import type { CatalogSystem, PersonDetail } from '@/lib/adminApi';
import { PersonHeaderActions } from './PersonHeaderActions';

const api = vi.hoisted(() => ({
  deletePerson: vi.fn(),
  endPersonSessions: vi.fn(),
  restorePerson: vi.fn(),
  sendResetCode: vi.fn(),
  setPersonActive: vi.fn(),
  unlockPerson: vi.fn(),
  updatePerson: vi.fn(),
}));
const notify = vi.hoisted(() => ({ notifyError: vi.fn(), notifySuccess: vi.fn() }));

vi.mock('@/lib/api', () => ({ API_BASE_URL: 'http://localhost:3000', api: {} }));
vi.mock('@/lib/adminApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/adminApi')>()), ...api }));
vi.mock('@/lib/notify', () => notify);

// covers: suite spec 0017 AC-8 (buttons by status, hidden and disabled menu items), AC-16 (the
// system an action sends), AC-17 (a deleted account), AC-18 (conflict handling)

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
  // One system only: a system admin resets sign in only for a person no other system uses
  roles: [{ role: 'MECHANIC', system: 'VRMS' }],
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

// The admin role of each system, so the rules know an admin account (who does what)
const catalog: CatalogSystem[] = (['VRMS', 'VMMS', 'BMS'] as const).map((code) => ({
  code,
  name: code,
  description: '',
  maxRolesPerUser: 1,
  roles: [
    { code: 'ADMIN', name: 'Admin', description: '', isSystemAdmin: true },
    { code: 'MECHANIC', name: 'Mechanic', description: '', isSystemAdmin: false },
    { code: 'OPERATIONS', name: 'Operations', description: '', isSystemAdmin: false },
  ],
}));
const ADMIN_VRMS = { role: 'ADMIN', system: 'VRMS' as const };

const actions = () => ({ settled: vi.fn(), conflict: vi.fn(() => false) });

async function openMenu() {
  await userEvent.click(screen.getByRole('button', { name: 'More account actions' }));
  return (await screen.findAllByRole('menuitem')).map((item) => item.textContent?.trim() ?? '');
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const fn of Object.values(api)) fn.mockResolvedValue(undefined);
});

describe('buttons by status (AC-8)', () => {
  it('shows Edit details and the menu for an active person, with no status button', () => {
    render(<PersonHeaderActions person={person()} me={me()} catalog={catalog} actions={actions()} />);
    expect(screen.getByRole('button', { name: 'Edit details' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Unlock account' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Send new one' })).not.toBeInTheDocument();
  });

  it('shows Unlock account for a locked person and unlocks with the first system the viewer admins', async () => {
    const a = actions();
    render(<PersonHeaderActions person={person({ isLocked: true })} me={me()} catalog={catalog} actions={a} />);
    await userEvent.click(screen.getByRole('button', { name: 'Unlock account' }));
    expect(api.unlockPerson).toHaveBeenCalledWith('p1', 'VRMS');
    expect(notify.notifySuccess).toHaveBeenCalledWith('Alberto Santiago can sign in again.');
    expect(a.settled).toHaveBeenCalledTimes(1);
  });

  it('shows Send new one for a pending person, and the menu says Send new temporary password', async () => {
    const a = actions();
    render(<PersonHeaderActions person={person({ passwordSet: false, emailVerified: false })} me={me()} catalog={catalog} actions={a} />);
    await userEvent.click(screen.getByRole('button', { name: 'Send new one' }));
    expect(api.sendResetCode).toHaveBeenCalledWith('p1', 'VRMS');
    expect(await openMenu()).toContain('Send new temporary password');
  });

  it('offers no temporary password for a person who set their own', async () => {
    render(<PersonHeaderActions person={person()} me={me()} catalog={catalog} actions={actions()} />);
    expect(await openMenu()).not.toContain('Send new temporary password');
  });

  it('does not call a pending person pending when they are also locked', () => {
    render(<PersonHeaderActions person={person({ passwordSet: false, isLocked: true })} me={me()} catalog={catalog} actions={actions()} />);
    expect(screen.queryByRole('button', { name: 'Send new one' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Unlock account' })).toBeInTheDocument();
  });
});

describe('the more actions menu (AC-8)', () => {
  it('lists every action for an active person in someone else\'s systems', async () => {
    render(<PersonHeaderActions person={person()} me={me()} catalog={catalog} actions={actions()} />);
    expect(await openMenu()).toEqual(['End all sessions', 'Deactivate', 'Delete account']);
  });

  it('gives a suite admin Deactivate and Remove from all systems on an admin account', async () => {
    render(<PersonHeaderActions person={person({ roles: [ADMIN_VRMS] })} me={me({ suiteAdmin: true, adminOf: [] })} catalog={catalog} actions={actions()} />);
    expect(await openMenu()).toEqual([
      'End all sessions',
      'Deactivate',
      'Remove from all systems',
      'Delete account',
    ]);
  });

  it('offers a suite admin Reactivate for an inactive admin and no code or session actions', async () => {
    render(<PersonHeaderActions person={person({ isActive: false, roles: [ADMIN_VRMS] })} me={me({ suiteAdmin: true, adminOf: [] })} catalog={catalog} actions={actions()} />);
    expect(await openMenu()).toEqual(['Reactivate', 'Remove from all systems', 'Delete account']);
  });

  it('gives a system admin Reactivate for a person only their system uses', async () => {
    render(<PersonHeaderActions person={person({ isActive: false })} me={me()} catalog={catalog} actions={actions()} />);
    expect(await openMenu()).toEqual(['Reactivate', 'Delete account']);
  });

  it('lets a system admin unlock and reset a person another system uses too', async () => {
    const shared = person({ roles: [{ role: 'MECHANIC', system: 'VRMS' }, { role: 'OPERATIONS', system: 'BMS' }], isLocked: true, passwordSet: false });
    render(<PersonHeaderActions person={shared} me={me()} catalog={catalog} actions={actions()} />);
    expect(screen.getByRole('button', { name: 'Unlock account' })).toBeInTheDocument();
    await openMenu();
    expect(screen.getByRole('menuitem', { name: /Send new temporary password/ })).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('says a deactivation by a system admin of a shared person only takes their own system', async () => {
    const shared = person({ roles: [{ role: 'MECHANIC', system: 'VRMS' }, { role: 'OPERATIONS', system: 'BMS' }] });
    render(<PersonHeaderActions person={shared} me={me()} catalog={catalog} actions={actions()} />);
    await openMenu();
    await userEvent.click(screen.getByRole('menuitem', { name: /Deactivate/ }));
    expect(await screen.findByText(/They lose their VRMS roles and can't open VRMS until you reactivate them\. BMS stays as it is\./)).toBeInTheDocument();
  });

  it('shows a suite admin no actions on an ordinary person: their system admin handles it', async () => {
    render(<PersonHeaderActions person={person()} me={me({ suiteAdmin: true, adminOf: [] })} catalog={catalog} actions={actions()} />);
    expect(screen.queryByRole('button', { name: 'Edit details' })).not.toBeInTheDocument();
    expect(await openMenu()).toEqual(['Their system admin handles this.']);
  });

  it('offers Reactivate in the system this admin took the person off', async () => {
    const off = person({ roles: [], otherSystems: ['BMS'], offIn: ['VRMS'] });
    render(<PersonHeaderActions person={off} me={me()} catalog={catalog} actions={actions()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Reactivate in VRMS' }));
    expect(api.setPersonActive).toHaveBeenCalledWith('p1', 'VRMS', true);
  });

  it('shows no ⋮ on your own page, where every item would be hidden', () => {
    render(<PersonHeaderActions person={person({ id: 'me' })} me={me()} catalog={catalog} actions={actions()} />);
    expect(screen.queryByRole('button', { name: 'More account actions' })).not.toBeInTheDocument();
  });

  it('shows no ⋮ on an inactive suite admin, where every item would be hidden', () => {
    render(<PersonHeaderActions person={person({ suiteAdmin: true, isActive: false })} me={me()} catalog={catalog} actions={actions()} />);
    expect(screen.getByRole('button', { name: 'Edit details' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More account actions' })).not.toBeInTheDocument();
  });

  it('shows no ⋮ on your own inactive page', () => {
    render(<PersonHeaderActions person={person({ id: 'me', isActive: false })} me={me()} catalog={catalog} actions={actions()} />);
    expect(screen.queryByRole('button', { name: 'More account actions' })).not.toBeInTheDocument();
  });

  it('hides Deactivate and Delete on a suite admin', async () => {
    render(<PersonHeaderActions person={person({ suiteAdmin: true })} me={me()} catalog={catalog} actions={actions()} />);
    expect(await openMenu()).toEqual(['End all sessions']);
  });

  it('disables Delete with "Shared with BMS" when a system admin shares the account with a system they do not admin', async () => {
    const shared = person({ roles: [{ role: 'MECHANIC', system: 'VRMS' }, { role: 'OPERATIONS', system: 'BMS' }] });
    render(<PersonHeaderActions person={shared} me={me()} catalog={catalog} actions={actions()} />);
    await openMenu();
    const del = screen.getByRole('menuitem', { name: /Delete account/ });
    expect(del).toHaveAttribute('aria-disabled', 'true');
    expect(del).toHaveTextContent('Shared with BMS');
  });

  it('lets a suite admin delete an admin account shared across systems', async () => {
    const shared = person({ roles: [ADMIN_VRMS, { role: 'OPERATIONS', system: 'BMS' }] });
    render(<PersonHeaderActions person={shared} me={me({ suiteAdmin: true, adminOf: [] })} catalog={catalog} actions={actions()} />);
    await openMenu();
    expect(screen.getByRole('menuitem', { name: /Delete account/ })).not.toHaveAttribute('aria-disabled', 'true');
  });
});

describe('a person with no role (AC-17)', () => {
  it('shows a suite admin no Edit details and nothing to do: not an admin account', async () => {
    const none = person({ roles: [], otherSystems: [] });
    render(<PersonHeaderActions person={none} me={me({ suiteAdmin: true, adminOf: [] })} catalog={catalog} actions={actions()} />);
    expect(screen.queryByRole('button', { name: 'Edit details' })).not.toBeInTheDocument();
    expect(await openMenu()).toEqual(['Their system admin handles this.']);
  });

  it('shows no ⋮ on your own page when you hold no role: the menu would be empty', () => {
    const none = person({ id: 'me', roles: [], otherSystems: [], suiteAdmin: true });
    render(<PersonHeaderActions person={none} me={me({ suiteAdmin: true, adminOf: [] })} catalog={catalog} actions={actions()} />);
    expect(screen.queryByRole('button', { name: 'More account actions' })).not.toBeInTheDocument();
  });
});

describe('a deleted account (AC-17)', () => {
  const deleted = person({ roles: [ADMIN_VRMS], deletedAt: '2026-11-23T10:00:00.000Z', restorableUntil: '2026-12-23T10:00:00.000Z' });

  it('shows only Restore to a suite admin, and restores with no system', async () => {
    const a = actions();
    render(<PersonHeaderActions person={deleted} me={me({ suiteAdmin: true, adminOf: [] })} catalog={catalog} actions={a} />);
    expect(screen.queryByRole('button', { name: 'Edit details' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'More account actions' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Restore' }));
    expect(api.restorePerson).toHaveBeenCalledWith('p1', null);
    expect(a.settled).toHaveBeenCalled();
  });

  it('shows a system admin nothing at all', () => {
    const { container } = render(<PersonHeaderActions person={deleted} me={me()} catalog={catalog} actions={actions()} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('when an action fails (AC-18)', () => {
  it('shows the server\'s message when nothing changed under the viewer', async () => {
    api.unlockPerson.mockRejectedValue({ response: { data: { message: 'Not allowed.' } } });
    const a = actions();
    render(<PersonHeaderActions person={person({ isLocked: true })} me={me()} catalog={catalog} actions={a} />);
    await userEvent.click(screen.getByRole('button', { name: 'Unlock account' }));
    expect(a.conflict).toHaveBeenCalledTimes(1);
    expect(notify.notifyError).toHaveBeenCalledTimes(1);
    expect(a.settled).not.toHaveBeenCalled();
    expect(notify.notifySuccess).not.toHaveBeenCalled();
  });

  it('stays quiet when the page already handled the conflict', async () => {
    api.unlockPerson.mockRejectedValue(new Error('409'));
    const a = actions();
    a.conflict.mockReturnValue(true);
    render(<PersonHeaderActions person={person({ isLocked: true })} me={me()} catalog={catalog} actions={a} />);
    await userEvent.click(screen.getByRole('button', { name: 'Unlock account' }));
    expect(a.conflict).toHaveBeenCalledTimes(1);
    expect(notify.notifyError).not.toHaveBeenCalled();
  });
});

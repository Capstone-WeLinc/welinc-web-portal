import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { AdminMe } from '@/lib/admin';
import type { RoleSummary, RolesData } from '@/lib/adminApi';
import { RolesPage } from './RolesPage';
import { groupSwitch, lockedWords, toggleGroup } from './rolesRules';

const api = vi.hoisted(() => ({ fetchRoles: vi.fn(), saveMatrix: vi.fn(), listPeople: vi.fn(), roleHistory: vi.fn() }));
const notify = vi.hoisted(() => ({ notifyError: vi.fn(), notifySuccess: vi.fn(), notify: vi.fn() }));

vi.mock('@/lib/api', () => ({ API_BASE_URL: 'http://localhost:3000', api: {} }));
vi.mock('@/lib/adminApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/adminApi')>()), ...api }));
vi.mock('@/lib/notify', () => notify);

// covers: the switch on each permission group's header (Roles page, suite spec 0018 child 0001 and 0024)

const permission = (key: string, label: string, lockedRoles: string[] = []) => ({
  key,
  label,
  description: `${label}.`,
  lockedRoles,
  defaultRoles: [],
});
const role = (code: string, name: string): RoleSummary => ({
  code,
  name,
  description: '',
  builtIn: true,
  isSystemAdmin: false,
  copiedFrom: null,
  peopleCount: 1,
  graceCount: 0,
  lastChanged: null,
});

/** Tickets: one of three on. Records: both on. Admin: one free cell, one locked off, one Admin only. */
function data(over: Partial<RolesData> = {}): RolesData {
  return {
    system: 'VRMS',
    supportsCustomRoles: true,
    canEdit: true,
    version: 3,
    roles: [role('CHIEF', 'Chief'), role('MECHANIC', 'Mechanic')],
    groups: [
      { name: 'Tickets', permissions: [permission('t.view', 'See tickets'), permission('t.edit', 'Edit tickets'), permission('t.costs', 'See costs')] },
      { name: 'Records', permissions: [permission('r.view', 'Open Reports'), permission('r.export', 'Download files')] },
      { name: 'Admin', permissions: [permission('a.lists', 'Edit lists'), permission('a.files', 'Remove files', ['CHIEF']), permission('a.team', 'Manage the team')] },
    ],
    cells: { CHIEF: ['t.view', 'r.view', 'r.export'], MECHANIC: [] },
    blocked: {
      CHIEF: { 'a.files': 'LOCKED', 'a.team': 'ADMIN_ONLY' },
      MECHANIC: { 'a.lists': 'NOT_IN_ROLE', 'a.files': 'NOT_IN_ROLE', 'a.team': 'ADMIN_ONLY' },
    },
    ...over,
  };
}
const keysOf = (d: RolesData, name: string) => d.groups.find((g) => g.name === name)?.permissions ?? [];

describe('group switch rules', () => {
  it('reads on, off and mixed from the shown values, over the cells that can change', () => {
    const d = data();
    expect(groupSwitch(d, {}, 'CHIEF', keysOf(d, 'Tickets'))).toEqual({ state: 'mixed', locked: 0 });
    expect(groupSwitch(d, {}, 'CHIEF', keysOf(d, 'Records'))).toEqual({ state: 'on', locked: 0 });
    expect(groupSwitch(d, {}, 'CHIEF', keysOf(d, 'Admin'))).toEqual({ state: 'off', locked: 2 });
    expect(groupSwitch(d, { 'CHIEF|a.lists': true }, 'CHIEF', keysOf(d, 'Admin')).state).toBe('on');
    expect(groupSwitch(d, {}, 'MECHANIC', keysOf(d, 'Admin'))).toEqual({ state: null, locked: 3 });
  });

  it('changes only free cells, and drops a cell that is back at its saved value', () => {
    const d = data();
    const on = toggleGroup(d, { 'MECHANIC|t.view': true }, 'CHIEF', 'Tickets');
    expect(on).toEqual({ 'MECHANIC|t.view': true, 'CHIEF|t.edit': true, 'CHIEF|t.costs': true });
    expect(toggleGroup(d, on, 'CHIEF', 'Tickets')).toEqual({ 'MECHANIC|t.view': true, 'CHIEF|t.view': false });
    expect(toggleGroup(d, {}, 'CHIEF', 'Admin')).toEqual({ 'CHIEF|a.lists': true });
    expect(toggleGroup(d, {}, 'MECHANIC', 'Admin')).toEqual({});
  });

  it('leaves a blocked cell that is still on alone', () => {
    const d = data({ cells: { CHIEF: ['a.lists', 'a.team'], MECHANIC: [] } });
    expect(toggleGroup(d, {}, 'CHIEF', 'Admin')).toEqual({ 'CHIEF|a.lists': false });
  });

  it('says how many are locked', () => {
    expect([lockedWords(0, 3), lockedWords(2, 3), lockedWords(3, 3)]).toEqual([null, '2 locked', 'All locked']);
  });
});

const me: AdminMe = {
  user: { id: 'me', name: 'Demo Admin', email: 'demo@example.com', picture: null },
  suiteAdmin: false,
  adminOf: ['VRMS'],
  codeRequired: false,
  codePassed: true,
};
async function open(code = 'CHIEF') {
  render(
    <MemoryRouter initialEntries={[`/admin/roles/VRMS/${code}`]}>
      <Routes>
        <Route path="/admin/roles/:system/:role" element={<RolesPage me={me} />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('searchbox', { name: 'Find a permission' });
  return userEvent.setup();
}
const whole = (group: string) => screen.getByRole('checkbox', { name: `All ${group} permissions` });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.listPeople.mockResolvedValue({ items: [], next: null });
  api.fetchRoles.mockImplementation(async () => data());
});

describe('the switch on a group header', () => {
  it('turns a mixed group on, then off, then back to nothing changed, saving nothing by itself', async () => {
    const user = await open();
    expect(whole('Tickets')).toHaveAttribute('aria-checked', 'mixed');
    await user.click(whole('Tickets'));
    expect(whole('Tickets')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getAllByText('Not saved')).toHaveLength(2);
    expect(screen.getByText('2 unsaved changes')).toBeInTheDocument();
    await user.click(whole('Tickets'));
    expect(whole('Tickets')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: 'See tickets' })).not.toBeChecked();
    expect(screen.getByText('1 unsaved change')).toBeInTheDocument();
    await user.click(screen.getByRole('switch', { name: 'See tickets' }));
    expect(screen.queryByText('Not saved')).toBeNull();
    expect(api.saveMatrix).not.toHaveBeenCalled();
  });

  it('turns a fully on group off and back on, which drops the change', async () => {
    const user = await open();
    await user.click(whole('Records'));
    expect(screen.getByText('2 unsaved changes')).toBeInTheDocument();
    await user.click(whole('Records'));
    expect(whole('Records')).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem('welinc:draft:me:roles:VRMS')).toBeNull();
    // The save bar fades out before it goes
    await waitFor(() => expect(screen.queryByText(/unsaved/)).toBeNull());
  });

  it('skips locked and blocked cells and says how many', async () => {
    const user = await open();
    expect(whole('Admin')).toHaveAccessibleDescription('2 locked');
    expect(screen.getByRole('button', { name: /^Admin.*0 of 3 allowed, 2 locked/ })).toBeInTheDocument();
    await user.click(whole('Admin'));
    expect(whole('Admin')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('1 unsaved change')).toBeInTheDocument();
  });

  it('shows no switch when nothing in the group can change', async () => {
    await open('MECHANIC');
    expect(screen.queryByRole('checkbox', { name: 'All Admin permissions' })).toBeNull();
    expect(screen.getByText('All locked')).toBeInTheDocument();
    expect(whole('Tickets')).toBeInTheDocument();
  });

  it('shows no switch or locked count on a role that can never change', async () => {
    api.fetchRoles.mockResolvedValue(data({ blocked: { CHIEF: 'ALL_LOCKED' } }));
    await open();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByText('All locked')).toBeNull();
  });

  it('shows no switch to a viewer who can only read', async () => {
    api.fetchRoles.mockResolvedValue(data({ canEdit: false }));
    await open();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByText('2 locked')).toBeNull();
  });

  it('hides while Find a permission filters, and comes back after', async () => {
    const user = await open();
    const find = screen.getByRole('searchbox', { name: 'Find a permission' });
    await user.type(find, 'costs');
    await waitFor(() => expect(screen.queryAllByRole('checkbox')).toHaveLength(0));
    expect(screen.getByRole('switch', { name: 'See costs' })).toBeInTheDocument();
    await user.clear(find);
    expect(whole('Tickets')).toBeInTheDocument();
  });

  it('sits outside the fold button and works by keyboard without folding the group', async () => {
    const user = await open();
    const fold = screen.getByRole('button', { name: /^Tickets/ });
    expect(fold).not.toContainElement(whole('Tickets'));
    fold.focus();
    await user.tab();
    expect(whole('Tickets')).toHaveFocus();
    await user.keyboard(' ');
    expect(whole('Tickets')).toHaveAttribute('aria-checked', 'true');
    await user.keyboard('{Enter}');
    expect(whole('Tickets')).toHaveAttribute('aria-checked', 'false');
    // Groups start folded, and the switch never opens one
    expect(fold).toHaveAttribute('aria-expanded', 'false');
  });

  it('needs the note when the group takes rights away, and saves it all in one call', async () => {
    api.saveMatrix.mockResolvedValue({});
    const user = await open();
    await user.click(whole('Records'));
    await user.click(screen.getByRole('button', { name: 'Review and save' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save 2 changes?' });
    const save = within(dialog).getByRole('button', { name: 'Save 2 changes' });
    expect(save).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /Note for the activity log/ }), 'No reports for now');
    await user.click(save);
    expect(api.saveMatrix).toHaveBeenCalledTimes(1);
    expect(api.saveMatrix).toHaveBeenCalledWith('VRMS', {
      version: 3,
      changes: [
        { role: 'CHIEF', key: 'r.view', allowed: false },
        { role: 'CHIEF', key: 'r.export', allowed: false },
      ],
      note: 'No reports for now',
    });
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { AdminMe } from '@/lib/admin';
import type { RolePermission, RoleSummary, RolesData } from '@/lib/adminApi';
import { RolesPage } from './RolesPage';
import { subgroupsOf, toggleGroup } from './rolesRules';

const api = vi.hoisted(() => ({ fetchRoles: vi.fn(), saveMatrix: vi.fn(), listPeople: vi.fn(), roleHistory: vi.fn() }));
const notify = vi.hoisted(() => ({ notifyError: vi.fn(), notifySuccess: vi.fn(), notify: vi.fn() }));

vi.mock('@/lib/api', () => ({ API_BASE_URL: 'http://localhost:3000', api: {} }));
vi.mock('@/lib/adminApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/adminApi')>()), ...api }));
vi.mock('@/lib/notify', () => notify);

// covers: subgroups inside a permission group (Tickets): a switch on each subgroup, none on the group

const permission = (key: string, label: string, subgroup?: string, lockedRoles: string[] = []): RolePermission => ({
  key,
  label,
  description: `${label}.`,
  lockedRoles,
  defaultRoles: [],
  ...(subgroup ? { subgroup } : {}),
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

/**
 * Tickets in three subgroups. Daily work: one of two on. Outside shops: both on. Overrides: one
 * free cell, one Admin only. Records has no subgroups and keeps its own switch.
 */
function data(over: Partial<RolesData> = {}): RolesData {
  return {
    system: 'VRMS',
    supportsCustomRoles: true,
    canEdit: true,
    version: 3,
    roles: [role('CHIEF', 'Chief'), role('MECHANIC', 'Mechanic')],
    groups: [
      {
        name: 'Tickets',
        permissions: [
          permission('t.view', 'See tickets', 'Daily work'),
          permission('t.work', 'Work tickets', 'Daily work'),
          permission('t.shop', 'Handle shop jobs', 'Outside shops'),
          permission('t.shop.costs', 'Shop money', 'Outside shops'),
          permission('t.unlock', 'Unlock closed tickets', 'Overrides'),
          permission('t.override', 'Override status', 'Overrides'),
        ],
      },
      { name: 'Records', permissions: [permission('r.view', 'Open Reports'), permission('r.export', 'Download files')] },
    ],
    cells: { CHIEF: ['t.view', 't.shop', 't.shop.costs'], MECHANIC: ['t.view'] },
    blocked: {
      CHIEF: { 't.override': 'ADMIN_ONLY' },
      MECHANIC: { 't.shop': 'NOT_IN_ROLE', 't.shop.costs': 'NOT_IN_ROLE', 't.unlock': 'NOT_IN_ROLE', 't.override': 'ADMIN_ONLY' },
    },
    ...over,
  };
}

describe('subgroup rules', () => {
  it('splits a group in first seen order, and says null for a group without subgroups', () => {
    const d = data();
    expect(subgroupsOf(d.groups[0].permissions)?.map((s) => [s.name, s.permissions.map((p) => p.key)])).toEqual([
      ['Daily work', ['t.view', 't.work']],
      ['Outside shops', ['t.shop', 't.shop.costs']],
      ['Overrides', ['t.unlock', 't.override']],
    ]);
    expect(subgroupsOf(d.groups[1].permissions)).toBeNull();
    // An older welinc-auth sends null or nothing
    expect(subgroupsOf([{ subgroup: null }, {}])).toBeNull();
  });

  it('turns one subgroup on or off, and never the whole group by its name', () => {
    const d = data();
    expect(toggleGroup(d, {}, 'CHIEF', 'Tickets', 'Daily work')).toEqual({ 'CHIEF|t.work': true });
    expect(toggleGroup(d, {}, 'CHIEF', 'Tickets', 'Outside shops')).toEqual({
      'CHIEF|t.shop': false,
      'CHIEF|t.shop.costs': false,
    });
    // The Admin only cell is skipped
    expect(toggleGroup(d, {}, 'CHIEF', 'Tickets', 'Overrides')).toEqual({ 'CHIEF|t.unlock': true });
    expect(toggleGroup(d, {}, 'CHIEF', 'Tickets')).toEqual({});
    expect(toggleGroup(d, {}, 'CHIEF', 'Records')).toEqual({ 'CHIEF|r.view': true, 'CHIEF|r.export': true });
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
const all = (name: string) => screen.getByRole('checkbox', { name: `All ${name} permissions` });
const sub = (name: string) => screen.getByRole('region', { name });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  api.listPeople.mockResolvedValue({ items: [], next: null });
  api.fetchRoles.mockImplementation(async () => data());
});

describe('the subgroup switches', () => {
  it('puts a switch on each subgroup and none on the Tickets heading, while other groups keep theirs', async () => {
    await open();
    expect(screen.queryByRole('checkbox', { name: 'All Tickets permissions' })).toBeNull();
    expect(all('Records')).toBeInTheDocument();
    expect(all('Daily work')).toHaveAttribute('aria-checked', 'mixed');
    expect(all('Outside shops')).toHaveAttribute('aria-checked', 'true');
    expect(all('Overrides')).toHaveAttribute('aria-checked', 'false');
    expect(within(sub('Daily work')).getByRole('button', { name: /^Daily work\s?, 1 of 2 allowed/ })).toBeInTheDocument();
    expect(within(sub('Daily work')).getByText('1 of 2 on')).toBeInTheDocument();
    // The group header still counts the whole group
    expect(screen.getByRole('button', { name: /^Tickets.*3 of 6 allowed, 1 locked/ })).toBeInTheDocument();
  });

  it('starts with the group and its subgroups folded, opens each on a click or by keyboard, and switches without opening', async () => {
    const user = await open();
    const tickets = screen.getByRole('button', { name: /^Tickets/ });
    const daily = within(sub('Daily work')).getByRole('button', { name: /^Daily work/ });
    expect(tickets).toHaveAttribute('aria-expanded', 'false');
    expect(daily).toHaveAttribute('aria-expanded', 'false');
    expect(within(sub('Outside shops')).getByRole('button', { name: /^Outside shops/ })).toHaveAttribute('aria-expanded', 'false');
    // The switch works with everything folded
    await user.click(all('Daily work'));
    expect(all('Daily work')).toHaveAttribute('aria-checked', 'true');
    expect(daily).toHaveAttribute('aria-expanded', 'false');
    expect(within(sub('Daily work')).getByText('2 of 2 on')).toBeInTheDocument();
    await user.click(tickets);
    expect(tickets).toHaveAttribute('aria-expanded', 'true');
    expect(daily).toHaveAttribute('aria-expanded', 'false');
    daily.focus();
    await user.keyboard('{Enter}');
    expect(daily).toHaveAttribute('aria-expanded', 'true');
    // Tab goes from the fold button to its switch, never inside it
    expect(daily).not.toContainElement(all('Daily work'));
    await user.tab();
    expect(all('Daily work')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Open all' }));
    expect(within(sub('Overrides')).getByRole('button', { name: /^Overrides/ })).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: 'Close all' }));
    expect(daily).toHaveAttribute('aria-expanded', 'false');
  });

  it('changes only its own subgroup, from mixed to on to off, saving nothing by itself', async () => {
    const user = await open();
    await user.click(all('Daily work'));
    expect(all('Daily work')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'Work tickets' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Unlock closed tickets' })).not.toBeChecked();
    expect(all('Overrides')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('1 unsaved change')).toBeInTheDocument();
    await user.click(all('Daily work'));
    expect(all('Daily work')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByRole('switch', { name: 'See tickets' })).not.toBeChecked();
    expect(screen.getByText('1 unsaved change')).toBeInTheDocument();
    await user.click(all('Daily work'));
    await user.click(all('Daily work'));
    await user.click(screen.getByRole('switch', { name: 'See tickets' }));
    await waitFor(() => expect(screen.queryByText('Not saved')).toBeNull());
    expect(api.saveMatrix).not.toHaveBeenCalled();
  });

  it('turns the row switches into a mixed subgroup', async () => {
    const user = await open();
    await user.click(screen.getByRole('switch', { name: 'Shop money' }));
    expect(all('Outside shops')).toHaveAttribute('aria-checked', 'mixed');
  });

  it('skips Admin only and locked cells, says how many, and hides the switch when none can change', async () => {
    const user = await open();
    expect(all('Overrides')).toHaveAccessibleDescription('1 locked');
    await user.click(all('Overrides'));
    expect(all('Overrides')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByText('1 unsaved change')).toBeInTheDocument();
    expect(screen.getByText('Admin only')).toBeInTheDocument();
  });

  it('shows no switch on a Mechanic subgroup that is all locked, and keeps the others', async () => {
    await open('MECHANIC');
    expect(screen.queryByRole('checkbox', { name: 'All Outside shops permissions' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'All Overrides permissions' })).toBeNull();
    expect(within(sub('Outside shops')).getByText('All locked')).toBeInTheDocument();
    expect(all('Daily work')).toHaveAttribute('aria-checked', 'mixed');
  });

  it('shows no switches to a viewer, nor while Find a permission filters, and keeps the subgroup heading of a match', async () => {
    api.fetchRoles.mockResolvedValueOnce(data({ canEdit: false }));
    const user = await open();
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(within(sub('Overrides')).getByText('Off', { selector: 'span' })).toBeInTheDocument();
    const find = screen.getByRole('searchbox', { name: 'Find a permission' });
    await user.type(find, 'unlock');
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Daily work' })).toBeNull());
    expect(within(sub('Overrides')).getByText('Unlock closed tickets')).toBeInTheDocument();
    expect(screen.queryByText('Override status')).toBeNull();
  });

  it('works with an older welinc-auth that sends no subgroups: Tickets keeps its own switch', async () => {
    const d = data();
    api.fetchRoles.mockResolvedValue({
      ...d,
      groups: d.groups.map((g) => ({ ...g, permissions: g.permissions.map((p) => ({ ...p, subgroup: undefined })) })),
    });
    await open();
    expect(all('Tickets')).toHaveAttribute('aria-checked', 'mixed');
    expect(screen.queryByRole('region', { name: 'Daily work' })).toBeNull();
  });

  it('lists a subgroup press in the review, needs the note when it takes rights away, and saves in one call', async () => {
    api.saveMatrix.mockResolvedValue({});
    const user = await open();
    await user.click(all('Outside shops'));
    await user.click(screen.getByRole('button', { name: 'Review and save' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save 2 changes?' });
    expect(within(dialog).getByText('Handle shop jobs')).toBeInTheDocument();
    expect(within(dialog).getByText('Shop money')).toBeInTheDocument();
    const save = within(dialog).getByRole('button', { name: 'Save 2 changes' });
    expect(save).toBeDisabled();
    await user.type(within(dialog).getByRole('textbox', { name: /Note for the activity log/ }), 'No outside shops now');
    await user.click(save);
    expect(api.saveMatrix).toHaveBeenCalledTimes(1);
    expect(api.saveMatrix).toHaveBeenCalledWith('VRMS', {
      version: 3,
      changes: [
        { role: 'CHIEF', key: 't.shop', allowed: false },
        { role: 'CHIEF', key: 't.shop.costs', allowed: false },
      ],
      note: 'No outside shops now',
    });
  }, 15000);
});

import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminMe } from '@/lib/admin';
import { SuiteAdminsView } from './SuiteAdminsView';

const api = vi.hoisted(() => ({ listPeople: vi.fn(), listSuiteAdmins: vi.fn() }));

vi.mock('@/lib/api', () => ({ API_BASE_URL: 'http://localhost:3000', api: {} }));
vi.mock('@/lib/adminApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/adminApi')>()), ...api }));

const me: AdminMe = {
  user: { id: 'me', name: 'Leonora Castillo', email: 'suite.admin@welinc.com', picture: null },
  suiteAdmin: true,
  adminOf: [],
  codeRequired: false,
  codePassed: true,
};

describe('Add a suite admin', () => {
  it('finds an eligible person who sits past a first page full of role holders', async () => {
    api.listSuiteAdmins.mockResolvedValue([]);
    const holder = { id: 'h', name: 'Ana', email: 'ana@welinc.com', suiteAdmin: false, roles: [{ system: 'VRMS', role: 'MECHANIC' }] };
    const free = { id: 'z', name: 'Zandro', email: 'zandro@welinc.com', suiteAdmin: false, roles: [] };
    api.listPeople.mockImplementation(({ cursor }: { cursor?: string }) =>
      Promise.resolve(cursor ? { items: [free], next: null } : { items: [holder], next: 'page-2' }),
    );
    const user = userEvent.setup();
    render(<SuiteAdminsView me={me} />);
    await user.click(await screen.findByRole('button', { name: /Add/ }));
    await user.type(screen.getByLabelText('Person'), 'an');
    expect(await screen.findByRole('button', { name: /Zandro/ })).toBeInTheDocument();
  });
});

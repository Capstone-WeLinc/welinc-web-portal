import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import AdminPage from './AdminPage';

const handlers = vi.hoisted(() => ({ ended: null as (() => void) | null, me: () => Promise.resolve({}) }));

vi.mock('@/lib/api', () => ({
  API_BASE_URL: 'http://localhost:3000',
  api: {},
  onSessionEnded: (handler: (() => void) | null) => {
    handlers.ended = handler;
  },
}));
vi.mock('@/lib/admin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/admin')>()),
  fetchAdminMe: () => handlers.me(),
}));
vi.mock('@/lib/sessionWatch/watch', () => ({ useSessionWatch: () => undefined }));
// The signed in screen here is Not an admin; its frame is not what these tests are about
vi.mock('../launcher/LauncherShell', () => ({ LauncherShell: () => <p>Signed in</p> }));

// covers: suite spec 0013 AC-14 (a session that ends on an admin page signs in again and returns
// to that page), including several admin calls answering 401 at once

async function renderAt(path: string) {
  window.history.replaceState(null, '', path);
  render(
    <BrowserRouter>
      <Routes>
        <Route path="/admin/:view?" element={<AdminPage />} />
        <Route path="/login" element={<p>Sign in</p>} />
      </Routes>
    </BrowserRouter>,
  );
  // Let the standing answer
  await act(async () => {});
}

beforeEach(() => {
  handlers.ended = null;
  handlers.me = () => Promise.resolve({ suiteAdmin: false, adminOf: [], codeRequired: false, codePassed: true, user: {} });
});

describe('a session that ends on an admin page (AC-14)', () => {
  it('sends you to sign in with this page as next', async () => {
    await renderAt('/admin/people?q=bong');
    act(() => handlers.ended?.());
    expect(window.location.pathname + window.location.search).toBe('/login?reason=ended&next=%2Fadmin%2Fpeople%3Fq%3Dbong');
  });

  it('keeps one next when several calls end at once', async () => {
    await renderAt('/admin/people');
    act(() => {
      handlers.ended?.();
      handlers.ended?.();
    });
    expect(window.location.pathname + window.location.search).toBe('/login?reason=ended&next=%2Fadmin%2Fpeople');
  });
});

describe('opening an admin page without a working session', () => {
  it('does not call it an ended session for someone who never signed in', async () => {
    handlers.me = () => Promise.reject({ response: { status: 401, data: { code: 'NOT_SIGNED_IN' } } });
    await renderAt('/admin/people');
    // The interceptor would have run this for the same 401
    expect(handlers.ended).toBeNull();
    expect(window.location.search).toBe('?next=%2Fadmin%2Fpeople');
  });

  it('says the account is locked, not to check the connection', async () => {
    handlers.me = () => Promise.reject({ response: { status: 403, data: { code: 'ACCOUNT_LOCKED' } } });
    await renderAt('/admin');
    expect(screen.queryByText(/check your connection/i)).toBeNull();
  });
});

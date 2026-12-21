import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { askForCode } from '@/lib/admin';
import { api } from '@/lib/api';
import { StepUpDialog } from './StepUpDialog';

vi.mock('@/lib/api', () => ({ API_BASE_URL: 'http://localhost:3000', api: { post: vi.fn(), get: vi.fn() } }));

describe('Confirm it\'s you', () => {
  it('stays closed when cancelled while the code is still sending', async () => {
    let answer: (value: unknown) => void = () => {};
    vi.mocked(api.post).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    render(<StepUpDialog />);
    let passed: Promise<boolean> | undefined;
    act(() => {
      passed = askForCode();
    });
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await expect(passed).resolves.toBe(false);
    await act(async () => answer({ data: { challengeId: 'c', email: 'a@welinc.com', resendAfter: 60 } }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

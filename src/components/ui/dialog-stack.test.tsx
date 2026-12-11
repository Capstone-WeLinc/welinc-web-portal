import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AlertDialog, AlertDialogContent, AlertDialogTitle } from './alert-dialog';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './dialog';
import { isCovered, pushLayer, removeLayer, resetLayers } from './dialog-stack';

describe('dialog stack', () => {
  it('covers every layer but the last one that opened', () => {
    resetLayers();
    pushLayer('a');
    pushLayer('b');
    expect(isCovered('a')).toBe(true);
    expect(isCovered('b')).toBe(false);
    removeLayer('b');
    expect(isCovered('a')).toBe(false);
    resetLayers();
  });

  it('hides the dialog under an open alert dialog, and shows it again when the alert closes', () => {
    const tree = (alertOpen: boolean) => (
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Lower</DialogTitle>
          <DialogDescription>Under</DialogDescription>
          {alertOpen && (
            <AlertDialog open>
              <AlertDialogContent>
                <AlertDialogTitle>Upper</AlertDialogTitle>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </DialogContent>
      </Dialog>
    );
    const { rerender } = render(tree(false));
    const lower = () => document.querySelector('[data-slot="dialog-content"]');
    expect(lower()?.getAttribute('data-covered')).toBe('false');

    rerender(tree(true));
    expect(lower()?.getAttribute('data-covered')).toBe('true');
    expect(document.querySelector('[data-slot="dialog-overlay"]')?.getAttribute('data-covered')).toBe('true');
    const upper = document.querySelector('[data-slot="alert-dialog-content"]');
    expect(upper?.getAttribute('data-covered')).toBe('false');
    expect(screen.getByText('Upper')).toBeTruthy();

    rerender(tree(false));
    expect(lower()?.getAttribute('data-covered')).toBe('false');
  });
});

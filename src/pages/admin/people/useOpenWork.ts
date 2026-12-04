import type { SystemCode } from '@/lib/admin';
import { getOpenWork } from '@/lib/adminApi';
import { useAsync } from '../useAsync';
import { openWorkCheck, type OpenWorkCheck } from './openWork';

/**
 * Suite spec 0021, AC-7: reads the person's open jobs once per mount. Mount it inside the dialog's
 * content, which unmounts on close, so every opening asks afresh and an answer that lands after
 * the close (or for another person, by the key) is dropped.
 */
export function useOpenWorkCheck(personId: string, heldSystems: readonly SystemCode[]): OpenWorkCheck {
  const { state } = useAsync(`open-work:${personId}`, () => getOpenWork(personId));
  if (state.kind === 'loading') return { kind: 'checking' };
  return openWorkCheck(state.kind === 'ready' ? state.value : null, heldSystems);
}

/**
 * AC-15, AC-16: the same read for a button that acts at once when there is nothing to say. Never
 * throws: a failed read becomes `failed` for someone with a VRMS role, else `none` (AC-9).
 */
export async function checkOpenWork(personId: string, heldSystems: readonly SystemCode[]): Promise<OpenWorkCheck> {
  try {
    return openWorkCheck(await getOpenWork(personId), heldSystems);
  } catch {
    return openWorkCheck(null, heldSystems);
  }
}

import { describe, it, expect } from 'vitest';
import type { EventView } from '@/lib/adminApi';
import { describeEvent } from './describeEvent';

describe('describeEvent', () => {
  it('names the system the way people read it', () => {
    const event = {
      type: 'SYSTEM_OPENED',
      reason: null,
      actor: { kind: 'SELF' },
      system: 'VMMS',
      device: null,
    } as unknown as EventView;
    expect(describeEvent(event, null).details).toBe('By the person · VMMMS');
  });
});

import { Minus } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { GroupSwitchState } from './rolesRules';

/**
 * Turns every permission of a group on or off. It looks like the row switches, with the knob in the
 * middle and a dash when only some are on. A `switch` role can't say "mixed", so this is a
 * `checkbox` to screen readers. The hit area is 44px tall.
 */
export function GroupSwitch({
  state,
  label,
  describedBy,
  onPress,
}: {
  state: GroupSwitchState;
  label: string;
  describedBy?: string;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={state === 'mixed' ? 'mixed' : state === 'on'}
      aria-label={label}
      aria-describedby={describedBy}
      onClick={onPress}
      className={cn(
        'relative inline-flex h-6.5 w-11 shrink-0 items-center rounded-full border transition-colors duration-(--duration-fold) ease-enter outline-none motion-reduce:transition-none',
        'after:absolute after:-inset-y-2.25 after:inset-x-0',
        'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
        state === 'on' && 'border-primary bg-primary',
        state === 'mixed' && 'border-primary bg-track',
        state === 'off' && 'border-input bg-muted',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none flex size-5 items-center justify-center rounded-full shadow-card transition-transform duration-(--duration-fold) ease-enter motion-reduce:transition-none',
          state === 'on' && 'translate-x-5 bg-card',
          state === 'mixed' && 'translate-x-2.75 bg-primary text-primary-foreground',
          state === 'off' && 'translate-x-0.5 bg-card',
        )}
      >
        {state === 'mixed' && <Minus className="size-3" strokeWidth={3} />}
      </span>
    </button>
  );
}

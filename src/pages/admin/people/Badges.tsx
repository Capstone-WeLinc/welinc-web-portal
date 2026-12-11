import { Badge } from '@/components/ui/badge';
import type { PeopleStatus } from '@/lib/adminApi';
import { STATUS_LABELS } from './personStatus';

/** Suite spec 0022: the people badges are the shared Soft square pills, sentence case. */
const STATUS_VARIANT: Record<PeopleStatus, 'destructive' | 'warning' | 'success' | 'secondary'> = {
  LOCKED: 'destructive',
  SETUP_PENDING: 'warning',
  EMAIL_NOT_VERIFIED: 'warning',
  ACTIVE: 'success',
  INACTIVE: 'secondary',
  DELETED: 'destructive',
};

export function StatusBadge({ status }: { status: PeopleStatus }) {
  return <Badge variant={STATUS_VARIANT[status]}>{STATUS_LABELS[status]}</Badge>;
}

export function DeletedBadge() {
  return <Badge variant="destructive">Deleted account</Badge>;
}

/** AC-23: a role that ends on its own (temporary access, AC-11). */
export function TemporaryBadge({ until }: { until: string }) {
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Manila' }).format(new Date(until));
  return <Badge variant="secondary">Temporary until {time}</Badge>;
}

export function SuiteAdminBadge() {
  return <Badge variant="default">Suite admin</Badge>;
}

/** AC-21: no other active admin of the person's systems is left to decide. */
export function OrphanBadge() {
  return <Badge variant="destructive">No admin left</Badge>;
}

import { systemLabel } from '@/lib/systemLabel';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { RoleChip } from '@/components/ui/role-chip';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { errorCode, type AdminMe, type SystemCode } from '@/lib/admin';
import { errorMessage, ReauthCancelled, updatePerson, type CatalogSystem, type PersonDetail } from '@/lib/adminApi';
import { notifySuccess } from '@/lib/notify';
import { cn } from '@/lib/utils';
import { PaneCard, SystemChip } from './peopleParts';
import { accessRows, personSystems, type AccessRow } from './peopleRules';
import { OpenJobs } from './OpenJobs';
import { checkOpenWork } from './useOpenWork';
import { goesAnyway, type OpenWorkCheck } from './openWork';
import type { PersonActions } from './personActions';

/**
 * Suite spec 0017, AC-12, AC-17 (boards `People4` and `People8`): every system as a row. Rows the
 * viewer admins offer Change role or Give access; a system someone else admins is read only.
 */
export function AccessTab({
  person,
  me,
  catalog,
  actions,
  onGiveAccess,
}: {
  person: PersonDetail;
  me: AdminMe;
  catalog: CatalogSystem[] | null;
  actions: PersonActions;
  onGiveAccess: (system: SystemCode) => void;
}) {
  const [changing, setChanging] = useState<Extract<AccessRow, { kind: 'held' }> | null>(null);
  const [appointing, setAppointing] = useState<Extract<AccessRow, { kind: 'held' }> | null>(null);
  const rows = accessRows(person, me, catalog);
  const none = personSystems(person).length === 0;

  return (
    <PaneCard title="Access">
      {none && (
        <p className="border-b border-divider px-5 py-3 text-small text-muted-foreground">No access to VRMS, VMMMS or BMS.</p>
      )}
      <ul>
        {rows.map((row) => (
          <li
            key={row.system}
            className="flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 border-b border-divider px-5 py-3 last:border-b-0"
          >
            <SystemChip system={row.system} filled={row.kind !== 'missing'} className="w-12" />
            <div className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
              <span
                className={cn(
                  'text-body',
                  row.kind === 'missing' ? 'text-muted-foreground' : 'font-semibold text-foreground',
                )}
              >
                {row.kind === 'missing' ? 'No access' : row.roles.join(', ') || 'A role'}
              </span>
              {row.kind === 'readonly' && (
                <span className="text-caption font-normal text-muted-foreground">Managed by the {systemLabel(row.system)} admin</span>
              )}
            </div>
            {row.kind === 'held' && row.action === 'change' && (
              <Button variant="outline" size="sm" onClick={() => setChanging(row)}>
                Change role
              </Button>
            )}
            {row.kind === 'held' && (row.action === 'appoint' || row.action === 'unappoint') && (
              <Button variant="outline" size="sm" onClick={() => setAppointing(row)}>
                {row.action === 'appoint' ? 'Make system admin' : 'Remove as system admin'}
              </Button>
            )}
            {row.kind === 'missing' && row.canGive && (
              <Button variant="outline" size="sm" className="border-dashed" onClick={() => onGiveAccess(row.system)}>
                <Plus aria-hidden="true" />
                Give access
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ChangeRoleDialog
        key={changing?.system ?? 'none'}
        row={changing}
        person={person}
        catalog={catalog}
        actions={actions}
        onClose={() => setChanging(null)}
      />
      <AppointDialog
        key={`appoint-${appointing?.system ?? 'none'}`}
        row={appointing}
        person={person}
        catalog={catalog}
        actions={actions}
        onClose={() => setAppointing(null)}
      />
    </PaneCard>
  );
}

/**
 * Who does what: a suite admin makes a person their system's admin, or removes them as one.
 * Only the admin role changes (in a one role system it replaces their role); the password is
 * asked again (`withReauth`).
 */
function AppointDialog({
  row,
  person,
  catalog,
  actions,
  onClose,
}: {
  row: Extract<AccessRow, { kind: 'held' }> | null;
  person: PersonDetail;
  catalog: CatalogSystem[] | null;
  actions: PersonActions;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  if (!row || !row.adminRole) return null;
  const { system, adminRole } = row;
  const appoint = row.action === 'appoint';
  const oneRole = (catalog?.find((s) => s.code === system)?.maxRolesPerUser ?? 1) === 1;
  const next = appoint
    ? oneRole
      ? [adminRole]
      : [...row.roleCodes, adminRole]
    : row.roleCodes.filter((code) => code !== adminRole);

  const send = async () => {
    setBusy(true);
    setProblem('');
    try {
      await updatePerson(person.id, system, { roleAssignments: next.map((role) => ({ role, system })) });
      notifySuccess(appoint ? `${person.name} is now a ${systemLabel(system)} admin.` : `${person.name} is no longer a ${systemLabel(system)} admin.`);
      onClose();
      actions.settled({ roleChanged: true });
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      const message = roleProblem(error, person.name, system);
      if (message) setProblem(message);
      else if (actions.conflict(error)) onClose();
      else setProblem(errorMessage(error, "We couldn't change the admin role. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{appoint ? `Make ${person.name} a ${systemLabel(system)} admin?` : `Remove ${person.name} as ${systemLabel(system)} admin?`}</DialogTitle>
          <DialogDescription>
            {appoint
              ? oneRole && row.roleCodes.length > 0
                ? `Admin replaces their ${row.roles.join(', ')} role in ${systemLabel(system)}. We ask for your password first.`
                : `They can manage ${systemLabel(system)} people, roles and permissions. We ask for your password first.`
              : next.length > 0
                ? `They keep their other ${systemLabel(system)} roles. We ask for your password first.`
                : `They keep no role in ${systemLabel(system)}; its admin can give them one. We ask for your password first.`}
          </DialogDescription>
        </DialogHeader>
        {problem && <p role="alert" className="text-body text-destructive">{problem}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} variant={appoint ? 'default' : 'destructive'} onClick={() => void send()}>
            {appoint ? 'Make system admin' : 'Remove as system admin'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** AC-13: one role per system, chosen from the catalog; Remove takes the person out of it. */
function ChangeRoleDialog({
  row,
  person,
  catalog,
  actions,
  onClose,
}: {
  row: Extract<AccessRow, { kind: 'held' }> | null;
  person: PersonDetail;
  catalog: CatalogSystem[] | null;
  actions: PersonActions;
  onClose: () => void;
}) {
  const system = row?.system;
  const roles = catalog?.find((s) => s.code === system)?.roles ?? [];
  const [choice, setChoice] = useState(row?.roleCodes[0] ?? '');
  const [busy, setBusy] = useState<null | 'save' | 'remove'>(null);
  const [problem, setProblem] = useState('');
  // Suite spec 0021, AC-16: leaving VRMS releases the person's jobs, so Remove checks them first
  const [jobs, setJobs] = useState<OpenWorkCheck | null>(null);
  const onlyAccess = personSystems(person).length === 1;

  if (!row || !system) return null;

  const remove = async () => {
    if (system !== 'VRMS' || jobs) return send('remove');
    setBusy('remove');
    setProblem('');
    const check = await checkOpenWork(person.id, personSystems(person));
    if (!goesAnyway(check)) return send('remove');
    setBusy(null);
    setJobs(check);
  };

  const send = async (kind: 'save' | 'remove') => {
    const next = kind === 'save' ? [{ role: choice, system }] : [];
    const label = roles.find((r) => r.code === choice)?.name ?? choice;
    setBusy(kind);
    setProblem('');
    try {
      await updatePerson(person.id, system, { roleAssignments: next });
      notifySuccess(
        kind === 'save' ? `${person.name} is now ${label} in ${systemLabel(system)}.` : `${person.name} no longer has access to ${systemLabel(system)}.`,
      );
      onClose();
      actions.settled({ roleChanged: true });
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      const message = roleProblem(error, person.name, system);
      if (message) setProblem(message);
      else if (actions.conflict(error)) onClose();
      else setProblem(errorMessage(error, "We couldn't change the role. Try again."));
    } finally {
      setBusy(null);
    }
  };

  const unchanged = row.roleCodes.length === 1 && row.roleCodes[0] === choice;
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change role in {systemLabel(system)}</DialogTitle>
          <DialogDescription>
            {row.roles.length >= 2
              ? `This replaces ${row.roles.join(' and ')}.`
              : `Their access in the other systems stays as it is.`}
          </DialogDescription>
        </DialogHeader>
        <fieldset className="flex flex-col gap-2" disabled={Boolean(busy)}>
          <legend className="sr-only">Role in {systemLabel(system)}</legend>
          {roles.map((role) => (
            <label
              key={role.code}
              className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 has-checked:border-primary has-checked:bg-info-bg has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input
                type="radio"
                name="change-role"
                value={role.code}
                checked={choice === role.code}
                onChange={() => setChoice(role.code)}
                className="mt-0.5 size-4 accent-primary outline-none"
              />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-body font-semibold text-foreground">{role.name}</span>
                  {role.builtIn === false && <RoleChip custom>Custom</RoleChip>}
                </span>
                {role.description && (
                  <span className="text-caption font-normal text-muted-foreground">{role.description}</span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
        {jobs && <OpenJobs check={jobs} />}
        {problem && (
          <p role="alert" className="text-body text-destructive">
            {problem}
          </p>
        )}
        <DialogFooter className="items-center sm:justify-between">
          <div className="flex flex-col items-start gap-1">
            <Button
              variant="destructive"
              size="sm"
              className="-ml-3"
              disabled={onlyAccess || Boolean(busy)}
              loading={busy === 'remove'}
              onClick={() => void remove()}
            >
              {jobs ? 'Remove anyway' : `Remove from ${systemLabel(system)}`}
            </Button>
            {onlyAccess && (
              <span className="text-caption font-normal text-muted-foreground">
                This is their only access. Deactivate them instead.
              </span>
            )}
          </div>
          <div className="flex gap-2">
            <Button variant="outline" disabled={Boolean(busy)} onClick={onClose}>
              Cancel
            </Button>
            <Button disabled={!choice || unchanged || Boolean(busy)} loading={busy === 'save'} onClick={() => void send('save')}>
              {busy === 'save' ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** AC-13: the role errors shown inside the dialog. */
function roleProblem(error: unknown, name: string, system: SystemCode): string | null {
  switch (errorCode(error)) {
    case 'LAST_ADMIN':
      return `${name} is the last active admin of ${systemLabel(system)}. Make someone else admin first.`;
    case 'TEMPORARY_ROLE':
      return 'This role is temporary and ends by itself.';
    case 'ROLE_LIMIT':
      return errorMessage(error, 'They hold as many roles as this system allows.');
    default:
      return null;
  }
}

import { systemLabel } from '@/lib/systemLabel';
import { useState, type FormEvent } from 'react';
import { KeyRound, LockOpen, LogOut, MoreVertical, Power, RotateCcw, Send, Trash2, UserRoundX } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { AdminMe, SystemCode } from '@/lib/admin';
import {
  deletePerson,
  endLiveSessions,
  listPersonSessions,
  errorMessage,
  ReauthCancelled,
  removeAllAccess,
  restorePerson,
  sendResetCode,
  setPersonActive,
  unlockPerson,
  updatePerson,
  type CatalogSystem,
  type PersonDetail,
} from '@/lib/adminApi';
import { notifyError, notifySuccess } from '@/lib/notify';
import { OpenJobs } from './OpenJobs';
import { useOpenWorkCheck } from './useOpenWork';
import { goesAnyway, type OpenWorkCheck } from './openWork';
import type { PersonActions } from './personActions';
import { useAsync } from '../useAsync';
import {
  actionSystem,
  isPending,
  mayActOn,
  offSystem,
  orList,
  personSystems,
  SYSTEM_ADMIN_HANDLES,
  sessionsEndedMessage,
  viewerAdmins,
} from './peopleRules';

type Confirm = null | 'deactivate' | 'delete' | 'sessions' | 'remove';

/**
 * Suite spec 0017, AC-8, AC-16 (board `People8`): the header buttons by status, Edit details, and
 * the ⋮ menu. Account wide actions send AC-16's system, never one the viewer picks; welinc-auth
 * asks for the viewer's password when the person is an admin elsewhere (`withReauth`).
 */
export function PersonHeaderActions({
  person,
  me,
  catalog,
  actions,
}: {
  person: PersonDetail;
  me: AdminMe;
  /** The systems catalog: which roles are a system's admin role (who does what). */
  catalog: CatalogSystem[] | null;
  actions: PersonActions;
}) {
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const self = person.id === me.user.id;
  // Who does what: a suite admin acts only on admin accounts; a system admin on their people
  const mayAct = mayActOn(person, me, catalog);
  const off = offSystem(person, me);
  const system = mayAct ? actionSystem(person, me) : null;
  const pending = isPending(person);
  // End all sessions has nothing to do for a person who is signed in nowhere: read who is, and
  // read again after each action here
  const [settledCount, setSettledCount] = useState(0);
  const canEndSessions = !!system && !self && person.isActive && !person.deletedAt && !off;
  const { state: sessionsState } = useAsync(`${person.id}|${system ?? ''}|${settledCount}`, () =>
    canEndSessions && system ? listPersonSessions(person.id, system) : Promise.resolve(null),
  );
  const noDevices = sessionsState.kind === 'ready' && sessionsState.value !== null && sessionsState.value.length === 0;

  /** Runs one action: a toast on success, the conflict rule or the server's message on failure. */
  const run = async (action: () => Promise<unknown>, done: string | (() => string), failed: string, quietGone = false) => {
    setBusy(true);
    try {
      await action();
      notifySuccess(typeof done === 'string' ? done : done());
      actions.settled({ quietGone });
      setSettledCount((n) => n + 1);
      return true;
    } catch (error) {
      if (error instanceof ReauthCancelled) return false;
      if (!actions.conflict(error)) notifyError(errorMessage(error, failed));
      return false;
    } finally {
      setBusy(false);
    }
  };

  // AC-17: a deleted account shows Restore (suite admins only) and nothing else
  if (person.deletedAt) {
    if (!me.suiteAdmin || !mayAct) return null;
    return (
      <Button
        loading={busy}
        onClick={() =>
          void run(
            () => restorePerson(person.id, null),
            `${person.name} is back, still inactive. Reactivate them when they should sign in.`,
            "We couldn't restore this account.",
          )
        }
      >
        <RotateCcw aria-hidden="true" />
        Restore
      </Button>
    );
  }

  // AC-8: a system admin can't delete an account shared with a system they don't admin
  const sharedWith = me.suiteAdmin ? [] : personSystems(person).filter((s) => !viewerAdmins(me, s));
  const canDelete = mayAct && !self && !person.suiteAdmin;
  const canSetStatus = !self && !person.suiteAdmin;
  const canRemoveAll = me.suiteAdmin && mayAct && !self && !person.suiteAdmin && personSystems(person).length > 0;
  // Who does what: a system admin's Deactivate of a person another system also uses takes them
  // off this system only
  const offOnly = !me.suiteAdmin && personSystems(person).length > 1;
  // The ⋮ menu shows only when it holds something: an action, or the one line that says who handles
  // this person (a viewer who may not act). With nothing in it there is no ⋮ at all.
  // Spec 0009, AC-38: a temporary password only while the person has not set their own
  const showSendCode = !!system && person.isActive && !person.passwordSet;
  const showEndSessions = !!system && !self && person.isActive;
  const showSetStatus = !!system && canSetStatus;
  const hasMenu = showSendCode || showEndSessions || showSetStatus || canRemoveAll || canDelete || !mayAct;
  const sendCode = (s: SystemCode) =>
    run(
      () => sendResetCode(person.id, s),
      `We emailed ${person.name} a new temporary password. It works once, for 24 hours.`,
      "We couldn't send a new temporary password.",
    );

  // Who does what: a person this viewer took off their system: Reactivate gives the roles back
  if (off && !system) {
    return (
      <Button
        loading={busy}
        onClick={() =>
          void run(
            () => setPersonActive(person.id, off, true),
            `${person.name} has their ${systemLabel(off)} access back.`,
            "We couldn't reactivate this person.",
          )
        }
      >
        <Power aria-hidden="true" />
        Reactivate in {systemLabel(off)}
      </Button>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {system && pending && (
        <Button loading={busy} onClick={() => void sendCode(system)}>
          <Send aria-hidden="true" />
          Send new one
        </Button>
      )}
      {system && person.isLocked && (
        <Button
          loading={busy}
          onClick={() =>
            void run(() => unlockPerson(person.id, system), `${person.name} can sign in again.`, "We couldn't unlock this account.")
          }
        >
          <LockOpen aria-hidden="true" />
          Unlock account
        </Button>
      )}
      {system && (
        <Button variant="outline" disabled={busy} onClick={() => setEditing(true)}>
          Edit details
        </Button>
      )}
      {hasMenu && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="max-sm:size-11" aria-label="More account actions" disabled={busy}>
              <MoreVertical aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            {showSendCode && system && (
              <DropdownMenuItem onSelect={() => void sendCode(system)}>
                <KeyRound aria-hidden="true" />
                Send new temporary password
              </DropdownMenuItem>
            )}
            {showEndSessions && (
              <DropdownMenuItem disabled={noDevices} onSelect={() => setConfirm('sessions')}>
                <LogOut aria-hidden="true" />
                {noDevices ? 'End all sessions (no devices signed in)' : 'End all sessions'}
              </DropdownMenuItem>
            )}
            {showSetStatus && system && (
              <DropdownMenuItem
                onSelect={() =>
                  person.isActive
                    ? setConfirm('deactivate')
                    : void run(
                        () => setPersonActive(person.id, system, true),
                        `${person.name} can sign in again.`,
                        "We couldn't reactivate this account.",
                      )
                }
              >
                <Power aria-hidden="true" />
                {person.isActive ? 'Deactivate' : 'Reactivate'}
              </DropdownMenuItem>
            )}
            {canRemoveAll && (
              <DropdownMenuItem onSelect={() => setConfirm('remove')}>
                <UserRoundX aria-hidden="true" />
                Remove from all systems
              </DropdownMenuItem>
            )}
            {canDelete && (
              <>
                {system && <DropdownMenuSeparator />}
                <DropdownMenuItem
                  variant="destructive"
                  disabled={sharedWith.length > 0}
                  onSelect={() => setConfirm('delete')}
                  className="flex-wrap"
                >
                  <Trash2 aria-hidden="true" />
                  Delete account
                  {sharedWith.length > 0 && (
                    <span className="basis-full pl-6 text-caption font-normal text-muted-foreground">
                      Shared with {orList(sharedWith.map(systemLabel))}
                    </span>
                  )}
                </DropdownMenuItem>
              </>
            )}
            {!mayAct && <DropdownMenuItem disabled>{SYSTEM_ADMIN_HANDLES}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      )}

      {system && (
        <EditDetailsDialog
          key={`${person.id}:${editing}`}
          open={editing}
          onOpenChange={setEditing}
          person={person}
          system={system}
          self={self}
          actions={actions}
        />
      )}

      {system && (
        <ConfirmAction
          open={confirm === 'deactivate'}
          onOpenChange={(open) => !open && setConfirm(null)}
          title={`Deactivate ${person.name}?`}
          body={
            offOnly
              ? `They lose their ${systemLabel(system)} roles and can't open ${systemLabel(system)} until you reactivate them. ${orList(personSystems(person).filter((s) => s !== system).map(systemLabel))} stays as it is.`
              : personSystems(person).length > 1
              ? `They are signed out at once and can't sign in to any system (${personSystems(person).map(systemLabel).join(', ')}) until someone reactivates them.`
              : 'They’re signed out now and can’t sign in until reactivated. Their open work gets flagged for reassignment.'
          }
          action="Deactivate"
          guard={{ personId: person.id, systems: personSystems(person), anyway: 'Deactivate anyway' }}
          onConfirm={() =>
            run(
              () => setPersonActive(person.id, system, false),
              offOnly ? `${person.name} has no access to ${systemLabel(system)} now.` : `${person.name} is deactivated.`,
              "We couldn't deactivate this account.",
            )
          }
        />
      )}
      {system && (
        <ConfirmAction
          open={confirm === 'sessions'}
          onOpenChange={(open) => !open && setConfirm(null)}
          title={`End every session of ${person.name}?`}
          body="They’re signed out on every device and sign in again."
          action="End all sessions"
          onConfirm={() => {
            let ended = 0;
            return run(
              async () => {
                ended = await endLiveSessions(person.id, system);
              },
              () => sessionsEndedMessage(person.name, ended),
              "We couldn't end the sessions.",
            );
          }}
        />
      )}
      {canRemoveAll && (
        <ConfirmAction
          open={confirm === 'remove'}
          onOpenChange={(open) => !open && setConfirm(null)}
          title={`Remove ${person.name} from every system?`}
          body={`They lose every role in ${personSystems(person).map(systemLabel).join(', ')} and are signed out at once. Their account stays, with no access, until a system admin gives it back.`}
          action="Remove from all systems"
          destructive
          guard={{ personId: person.id, systems: personSystems(person), anyway: 'Remove anyway' }}
          onConfirm={() =>
            run(
              () => removeAllAccess(person.id),
              `${person.name} has no access to any system now.`,
              "We couldn't remove this person's access.",
            )
          }
        />
      )}
      <ConfirmAction
        open={confirm === 'delete'}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={`Delete ${person.name}'s account?`}
        body="They are signed out and can't sign in. You can restore the account during the grace period; after that their name and email are erased for good."
        action="Delete account"
        destructive
        guard={{ personId: person.id, systems: personSystems(person), anyway: 'Delete anyway' }}
        onConfirm={() =>
          run(
            // AC-16: a suite admin deletes with no system; a system admin sends AC-16's system
            () => deletePerson(person.id, me.suiteAdmin ? null : system),
            `${person.name}'s account is deleted.`,
            "We couldn't delete this account.",
            true,
          )
        }
      />
    </div>
  );
}

/** Name and email; a role changes from the Access tab (AC-12, AC-13). */
function EditDetailsDialog({
  open,
  onOpenChange,
  person,
  system,
  self,
  actions,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  person: PersonDetail;
  system: SystemCode;
  self: boolean;
  actions: PersonActions;
}) {
  const [name, setName] = useState(person.name);
  const [email, setEmail] = useState(person.email);
  const [errors, setErrors] = useState<{ name?: string; email?: string }>({});
  const [problem, setProblem] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const found: { name?: string; email?: string } = {};
    if (!name.trim()) found.name = 'Enter a name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) found.email = 'Enter an email like name@example.com.';
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    const input: { name?: string; email?: string } = {};
    if (name.trim() !== person.name) input.name = name.trim();
    if (!self && email.trim().toLowerCase() !== person.email.toLowerCase()) input.email = email.trim();
    if (Object.keys(input).length === 0) {
      onOpenChange(false);
      return;
    }
    setSaving(true);
    setProblem('');
    try {
      const next = await updatePerson(person.id, system, input);
      notifySuccess(`${next.name} is saved.`);
      onOpenChange(false);
      actions.settled();
    } catch (error) {
      if (error instanceof ReauthCancelled) return;
      if (actions.conflict(error)) onOpenChange(false);
      else setProblem(errorMessage(error, "We couldn't save the changes."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit {person.name}</DialogTitle>
          <DialogDescription>A new email is confirmed at their next sign in.</DialogDescription>
        </DialogHeader>
        <form id="edit-details" noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-details-name">Full name</Label>
            <Input
              id="edit-details-name"
              value={name}
              autoComplete="off"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? 'edit-details-name-error' : undefined}
              onChange={(e) => setName(e.target.value)}
            />
            {errors.name && (
              <p id="edit-details-name-error" className="text-small text-destructive">
                {errors.name}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="edit-details-email">Email</Label>
            <Input
              id="edit-details-email"
              type="email"
              value={email}
              disabled={self}
              autoComplete="off"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={self ? 'edit-details-email-hint' : errors.email ? 'edit-details-email-error' : undefined}
              onChange={(e) => setEmail(e.target.value)}
            />
            {self && (
              <p id="edit-details-email-hint" className="text-small text-muted-foreground">
                Change your own email from your profile, with a code.
              </p>
            )}
            {errors.email && (
              <p id="edit-details-email-error" className="text-small text-destructive">
                {errors.email}
              </p>
            )}
          </div>
          {problem && (
            <p role="alert" className="text-body text-destructive">
              {problem}
            </p>
          )}
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="edit-details" loading={saving}>
            {saving ? 'Saving…' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Suite spec 0021: a close account confirm first asks for the person's open jobs. */
type OpenWorkGuard = { personId: string; systems: SystemCode[]; anyway: string };

type ConfirmContentProps = {
  title: string;
  body: string;
  action: string;
  destructive?: boolean;
  guard?: OpenWorkGuard;
  onConfirm: () => Promise<boolean>;
};

type ConfirmState = { busy: boolean; setBusy: (busy: boolean) => void; onDone: () => void };

function ConfirmAction({
  open,
  onOpenChange,
  ...content
}: { open: boolean; onOpenChange: (open: boolean) => void } & ConfirmContentProps) {
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <AlertDialogContent>
        {/* Mounted only while open, so the open jobs read runs afresh at each opening (AC-7) */}
        {content.guard ? (
          <GuardedBody {...content} guard={content.guard} busy={busy} setBusy={setBusy} onDone={() => onOpenChange(false)} />
        ) : (
          <ConfirmBody {...content} check={null} busy={busy} setBusy={setBusy} onDone={() => onOpenChange(false)} />
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}

function GuardedBody(props: ConfirmContentProps & ConfirmState & { guard: OpenWorkGuard }) {
  const check = useOpenWorkCheck(props.guard.personId, props.guard.systems);
  return <ConfirmBody {...props} check={check} />;
}

function ConfirmBody({
  title,
  body,
  action,
  destructive,
  guard,
  onConfirm,
  busy,
  setBusy,
  onDone,
  check,
}: ConfirmContentProps & ConfirmState & { check: OpenWorkCheck | null }) {
  const label = check && guard && goesAnyway(check) ? guard.anyway : action;
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{body}</AlertDialogDescription>
      </AlertDialogHeader>
      {check && <OpenJobs check={check} />}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
        <AlertDialogAction
          variant={destructive ? 'destructive' : 'default'}
          disabled={busy || check?.kind === 'checking'}
          onClick={(e) => {
            e.preventDefault();
            setBusy(true);
            void onConfirm().then((ok) => {
              setBusy(false);
              if (ok) onDone();
            });
          }}
        >
          {label}
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

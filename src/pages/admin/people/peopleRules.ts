import type { AdminMe, SystemCode } from '@/lib/admin';
import type { CatalogSystem, ManagedPerson, PeopleGroup, PeopleSort, PersonDetail } from '@/lib/adminApi';
import { formatDate, formatDateTime } from '@/lib/format';
import { systemLabel } from '@/lib/systemLabel';
import { SYSTEMS } from '../useAdminSystem';
import { roleNames } from '../useCatalogs';
import { roleName } from './personStatus';

/*
  Suite spec 0017: the display rules of the People page, kept pure so they are tested on their
  own. The person is shown whole: every rule reads the person's roles in every system plus the
  viewer's standing (`me`), never a system picked first. The server still enforces every rule.
*/

export const PEOPLE_GROUPS: readonly { group: PeopleGroup; label: string }[] = [
  { group: 'attention', label: 'Needs attention' },
  { group: 'active', label: 'Active' },
  { group: 'inactive', label: 'Inactive' },
];

export const PEOPLE_SORTS: readonly { sort: PeopleSort; label: string }[] = [
  { sort: 'name', label: 'Name, A to Z' },
  { sort: 'lastSignedIn', label: 'Last signed in' },
  { sort: 'newest', label: 'Newest first' },
];

/** The People list asks 25 a page (AC-5, AC-20). */
export const PEOPLE_PAGE_SIZE = 25;

/** AC-3: an unknown `?sort` falls back to Name. */
export function parseSort(raw: string | null): PeopleSort {
  return PEOPLE_SORTS.find((s) => s.sort === raw)?.sort ?? 'name';
}

export function sortLabel(sort: PeopleSort): string {
  return PEOPLE_SORTS.find((s) => s.sort === sort)!.label;
}

/** The systems the viewer admins, in VRMS, VMMS, BMS order (a suite admin: all three). */
export function viewerSystems(me: AdminMe): SystemCode[] {
  return me.suiteAdmin ? [...SYSTEMS] : SYSTEMS.filter((s) => me.adminOf.includes(s));
}

export function viewerAdmins(me: AdminMe, system: SystemCode): boolean {
  return me.suiteAdmin || me.adminOf.includes(system);
}

/**
 * AC-3: the system filter's choices after All. A suite admin gets all three, an admin of two or
 * more systems gets theirs, an admin of one system gets no filter (an empty list).
 */
export function filterChoices(me: AdminMe): SystemCode[] {
  const systems = viewerSystems(me);
  return systems.length >= 2 ? systems : [];
}

/** AC-3: `?system` sets the list filter; one the viewer can't pick falls back to All (null). */
export function parseListSystem(me: AdminMe, raw: string | null): SystemCode | null {
  return filterChoices(me).find((s) => s === raw) ?? null;
}

/** Every system the person is in, in VRMS, VMMS, BMS order (from `roles` and `otherSystems`). */
export function personSystems(person: Pick<ManagedPerson, 'roles' | 'otherSystems'>): SystemCode[] {
  const inSystem = new Set<SystemCode>([...person.roles.map((r) => r.system), ...person.otherSystems]);
  return SYSTEMS.filter((s) => inSystem.has(s));
}

/**
 * AC-15: the Activity tab's system filter, the systems both the viewer admins and the person is
 * in. A system the person isn't in answers 404, so it is never offered; with fewer than two
 * there is nothing to pick and the filter hides.
 */
export function activityFilters(person: Pick<ManagedPerson, 'roles' | 'otherSystems'>, me: AdminMe): SystemCode[] {
  const theirs = new Set(personSystems(person));
  const shared = viewerSystems(me).filter((s) => theirs.has(s));
  return shared.length >= 2 ? shared : [];
}

/** AC-6: a code chip per system, filled where the viewer admins it (suite admin: all). */
export function systemChips(person: ManagedPerson, me: AdminMe): { system: SystemCode; filled: boolean }[] {
  return personSystems(person).map((system) => ({ system, filled: viewerAdmins(me, system) }));
}

/** Role labels of one system, in the catalog's order of the person's roles. */
export function roleLabels(person: Pick<ManagedPerson, 'roles'>, system: SystemCode, catalog: CatalogSystem[] | null): string[] {
  const names = roleNames(catalog, system);
  return person.roles.filter((r) => r.system === system).map((r) => roleName(r.role, names));
}

/** "VMMS or BMS", "VRMS, VMMS or BMS". */
export function orList(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

export type PillTone = 'error' | 'warning' | 'muted' | 'navy' | 'success';

/**
 * AC-7: one pill, the first that applies: Deleted account (with the restore date),
 * Inactive, Locked, Pending (setup pending), Active. Email not verified shows Active.
 */
export function personPill(
  person: Pick<ManagedPerson, 'isActive' | 'isLocked' | 'passwordSet' | 'deletedAt' | 'offIn'> & {
    restorableUntil?: string | null;
  },
): { label: string; tone: PillTone } {
  if (person.deletedAt) {
    return {
      label: person.restorableUntil ? `Deleted account, restorable until ${formatDate(person.restorableUntil)}` : 'Deleted account',
      tone: 'error',
    };
  }
  // Who does what: a system admin took them off that system only
  if (person.offIn && person.offIn.length > 0) return { label: `No access to ${orList(person.offIn.map(systemLabel))}`, tone: 'muted' };
  if (!person.isActive) return { label: 'Inactive', tone: 'muted' };
  if (person.isLocked) return { label: 'Locked', tone: 'error' };
  if (!person.passwordSet) return { label: 'Pending', tone: 'navy' };
  return { label: 'Active', tone: 'success' };
}

/** AC-7: "[Role] in [first system], plus [n] more system(s)", or no access at all. */
export function roleLine(person: Pick<ManagedPerson, 'roles' | 'otherSystems'>, catalog: CatalogSystem[] | null): string {
  const systems = personSystems(person);
  if (systems.length === 0) return 'No access to any system';
  const [first, ...rest] = systems;
  const labels = roleLabels(person, first, catalog);
  const role = labels.length > 0 ? labels.join(' and ') : 'A role';
  if (rest.length === 0) return `${role} in ${first}`;
  return `${role} in ${first}, plus ${rest.length} more system${rest.length === 1 ? '' : 's'}`;
}

export type AccessSummaryRow = { system: SystemCode; roles: string[]; temporaryUntil: string | null };

/** When a system's temporary access ends: the latest end of its temporary roles, else null. */
export function temporaryUntilIn(person: Pick<ManagedPerson, 'roles'>, system: SystemCode): string | null {
  const ends = person.roles
    .filter((r) => r.system === system && r.temporaryUntil)
    .map((r) => r.temporaryUntil as string)
    .sort();
  return ends.length > 0 ? ends[ends.length - 1] : null;
}

/** AC-10: the Overview's Access card, one row per system the person is in, plus the rest. */
export function accessSummary(
  person: Pick<ManagedPerson, 'roles' | 'otherSystems'>,
  catalog: CatalogSystem[] | null,
): { rows: AccessSummaryRow[]; noAccess: SystemCode[] } {
  const systems = personSystems(person);
  return {
    rows: systems.map((system) => ({
      system,
      roles: roleLabels(person, system, catalog),
      temporaryUntil: temporaryUntilIn(person, system),
    })),
    noAccess: SYSTEMS.filter((s) => !systems.includes(s)),
  };
}

/**
 * AC-16: the one system an account wide action sends, never picked by the viewer: the first
 * system (VRMS, VMMS, BMS) the person is in and the viewer admins; for a suite admin, the first
 * system the person is in. Null when there is none (a person with no role).
 */
export function actionSystem(person: Pick<ManagedPerson, 'roles' | 'otherSystems'>, me: AdminMe): SystemCode | null {
  return personSystems(person).find((s) => viewerAdmins(me, s)) ?? null;
}

/** Who does what: the 403 `NOT_AN_ADMIN_ACCOUNT` line, where a suite admin can't act. */
export const SYSTEM_ADMIN_HANDLES = 'Their system admin handles this.';

/**
 * Who does what: an admin account holds the admin role in some system, or is a suite admin.
 * Unknown (false) until the systems catalog is read.
 */
export function isAdminAccount(
  person: Pick<PersonDetail, 'roles' | 'suiteAdmin'>,
  catalog: CatalogSystem[] | null,
): boolean {
  if (person.suiteAdmin) return true;
  return person.roles.some((r) =>
    catalog?.find((s) => s.code === r.system)?.roles.some((role) => role.code === r.role && role.isSystemAdmin),
  );
}

/**
 * Who does what: a system admin acts on anyone of their system; a suite admin only on admin
 * accounts (the server answers `NOT_AN_ADMIN_ACCOUNT` for everyone else).
 */
export function mayActOn(
  person: Pick<PersonDetail, 'roles' | 'suiteAdmin'>,
  me: AdminMe,
  catalog: CatalogSystem[] | null,
): boolean {
  return !me.suiteAdmin || isAdminAccount(person, catalog);
}

/**
 * Who does what: the system this viewer took the person off ("No access to <system>"), where
 * Reactivate gives their roles back; null when there is none.
 */
export function offSystem(person: Pick<ManagedPerson, 'offIn'>, me: AdminMe): SystemCode | null {
  if (me.suiteAdmin) return null;
  return SYSTEMS.find((s) => (person.offIn ?? []).includes(s) && me.adminOf.includes(s)) ?? null;
}

/** Who does what: adding people and giving or changing roles is the system admin's, never a suite admin's. */
export function canGiveAccess(me: AdminMe): boolean {
  return !me.suiteAdmin;
}

/** "just now", "5 minutes ago", "3 hours ago", "yesterday", "4 days ago", then the date. */
export function relativeTime(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return `on ${formatDate(iso)}`;
}

/**
 * AC-4: a row's sub line. Sorted by last sign in, when they last signed in; by newest, when the
 * account was made; otherwise the role (with a system filter, the role there; in All, the roles
 * in the viewer's systems, each label once).
 */
export function subLine(
  person: ManagedPerson,
  { sort, system, me, catalog, now }: {
    sort: PeopleSort;
    system: SystemCode | null;
    me: AdminMe;
    catalog: CatalogSystem[] | null;
    now?: number;
  },
): string {
  if (sort === 'lastSignedIn') {
    return person.lastSignedInAt ? `Signed in ${relativeTime(person.lastSignedInAt, now)}` : 'Never signed in';
  }
  if (sort === 'newest') return `Added ${formatDate(person.createdAt)}`;
  const systems = system ? [system] : viewerSystems(me);
  const labels = [...new Set(systems.flatMap((s) => roleLabels(person, s, catalog)))];
  if (labels.length > 0) return labels.join(', ');
  // Who does what: taken off this viewer's system only
  const off = (person.offIn ?? []).filter((s) => systems.includes(s));
  if (off.length > 0) return `No access to ${orList(off.map(systemLabel))}`;
  return personSystems(person).length > 0 ? 'No role in your systems' : 'No access to any system';
}

/** "Until Nov 24 18:00" for a temporary row (AC-10, AC-12). */
export function untilLabel(iso: string): string {
  return `Until ${formatDateTime(iso)}`;
}

/**
 * The admin never sees the temporary password, only that it went out and how long it has left:
 * "Sent, expires in 24 h", "Sent, expires in 40 min".
 */
export function temporaryPasswordLeft(expiresAt: string, now = Date.now()): string {
  const minutes = Math.max(1, Math.ceil((new Date(expiresAt).getTime() - now) / 60_000));
  return minutes >= 60 ? `Sent, expires in ${Math.round(minutes / 60)} h` : `Sent, expires in ${minutes} min`;
}

/** AC-11: the Sign in card's rows. */
export function signInFacts(person: PersonDetail, now = Date.now()): { label: string; value: string; tone: 'ok' | 'bad' | 'note' }[] {
  const pending = person.isActive && !person.isLocked && !person.passwordSet;
  if (pending) {
    const rows: { label: string; value: string; tone: 'ok' | 'bad' | 'note' }[] = [
      { label: 'Password', value: 'Not set yet', tone: 'note' },
      { label: 'Email', value: 'Not verified', tone: 'note' },
    ];
    if (person.setupCodeExpiresAt) {
      const expired = new Date(person.setupCodeExpiresAt).getTime() <= now;
      rows.push({
        label: 'Temporary password',
        value: expired ? 'Expired' : temporaryPasswordLeft(person.setupCodeExpiresAt, now),
        tone: expired ? 'bad' : 'note',
      });
    }
    return rows;
  }
  return [
    {
      label: 'Password',
      value: person.isLocked ? 'Locked' : person.passwordSet ? 'Set' : 'Not set yet',
      tone: person.isLocked ? 'bad' : person.passwordSet ? 'ok' : 'note',
    },
    { label: 'Email', value: person.emailVerified ? 'Verified' : 'Not verified', tone: person.emailVerified ? 'ok' : 'note' },
    {
      label: 'Signed in devices',
      value: person.sessionCount > 0 ? String(person.sessionCount) : 'None',
      tone: 'ok',
    },
    {
      label: 'Wrong passwords, last 30 days',
      value: String(person.failedSignIns30d),
      tone: person.failedSignIns30d > 0 ? 'bad' : 'ok',
    },
  ];
}

/** AC-11: a Pending person (setup not done, account active and not locked). */
export function isPending(person: Pick<ManagedPerson, 'isActive' | 'isLocked' | 'passwordSet'>): boolean {
  return person.isActive && !person.isLocked && !person.passwordSet;
}

export type AccessRow =
  | {
      kind: 'held';
      system: SystemCode;
      roles: string[];
      roleCodes: string[];
      temporaryUntil: string | null;
      /**
       * What the row offers: Change role (the system's admin), Make or Remove system admin (a
       * suite admin, who changes only the admin role), or nothing (self, a suite admin's row).
       */
      action: 'change' | 'appoint' | 'unappoint' | 'none';
      /** The system's admin role code, from the catalog (null until it is read). */
      adminRole: string | null;
    }
  | { kind: 'missing'; system: SystemCode; canGive: boolean }
  | { kind: 'readonly'; system: SystemCode; roles: string[] };

/**
 * AC-12: the Access tab's rows in VRMS, VMMS, BMS order. A suite admin sees all three systems; a
 * system admin sees their own plus the person's other systems. Rows a system admin admins can be
 * changed (not on your own page or a suite admin); a suite admin only reads.
 */
export function accessRows(
  person: Pick<PersonDetail, 'id' | 'roles' | 'otherSystems' | 'suiteAdmin'>,
  me: AdminMe,
  catalog: CatalogSystem[] | null,
): AccessRow[] {
  const holds = personSystems(person);
  const self = person.id === me.user.id;
  return SYSTEMS.filter((s) => holds.includes(s) || viewerAdmins(me, s)).map((system): AccessRow => {
    if (!holds.includes(system)) {
      return { kind: 'missing', system, canGive: canGiveAccess(me) && !person.suiteAdmin && !self };
    }
    const roles = roleLabels(person, system, catalog);
    if (!viewerAdmins(me, system)) return { kind: 'readonly', system, roles };
    const temporaryUntil = temporaryUntilIn(person, system);
    const roleCodes = person.roles.filter((r) => r.system === system).map((r) => r.role);
    const adminRole = catalog?.find((s) => s.code === system)?.roles.find((r) => r.isSystemAdmin)?.code ?? null;
    // Who does what: the system's own admin changes roles; a suite admin only appoints or removes
    // that system's admin
    const suiteAction = !adminRole ? 'none' : roleCodes.includes(adminRole) ? 'unappoint' : 'appoint';
    return {
      kind: 'held',
      system,
      roles,
      roleCodes,
      temporaryUntil,
      action: self || person.suiteAdmin ? 'none' : me.suiteAdmin ? suiteAction : 'change',
      adminRole,
    };
  });
}

// ---- the person's tabs ------------------------------------------------------------------------

export type PersonTab = 'overview' | 'access' | 'devices' | 'activity';

const PERSON_TABS: readonly PersonTab[] = ['overview', 'access', 'devices', 'activity'];

/** Suite spec 0018, child 0002 AC-25: `?tab=access` opens that tab first; anything else Overview. */
export function tabFromQuery(search: string): PersonTab {
  const asked = new URLSearchParams(search).get('tab');
  return PERSON_TABS.find((t) => t === asked) ?? 'overview';
}

/** The toast after End all sessions: "everywhere" only when there was something to end. */
export function sessionsEndedMessage(name: string, ended: number): string {
  return ended > 0 ? `${name} is signed out everywhere.` : `${name} isn't signed in anywhere, so there was nothing to end.`;
}

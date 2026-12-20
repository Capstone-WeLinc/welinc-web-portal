import { systemLabel } from '@/lib/systemLabel';
import type { AdminMe, SystemCode } from '@/lib/admin';
import type { BlockReason, ManagedPerson, PermissionMatrix, RoleHistoryItem, RoleSummary, RolesData } from '@/lib/adminApi';
import type { DraftChange } from '@/lib/drafts/drafts';
import { cellId, shownValue, type MatrixDraft } from '../permissions/matrixDraft';

// Suite spec 0018, child 0001 (board Roles9): the Roles page's pure rules. Values come from
// `GET /auth/admin/roles/:system` (umbrella spec, Value sourcing).

/** AC-1, AC-2: the order systems are offered in. */
export const ROLE_SYSTEMS: readonly SystemCode[] = ['VRMS', 'VMMS', 'BMS'];

/** The systems this viewer may open: every one for a suite admin, else the ones they admin. */
export function roleSystems(me: AdminMe): SystemCode[] {
  return ROLE_SYSTEMS.filter((s) => me.suiteAdmin || me.adminOf.includes(s));
}

/** A system from the address, when the viewer may open it (any case), else null. */
export function parseRoleSystem(me: AdminMe, value: string | null | undefined): SystemCode | null {
  const upper = value?.toUpperCase();
  return roleSystems(me).find((s) => s === upper) ?? null;
}

export function rolesHref(system: SystemCode, role?: string): string {
  return role ? `/admin/roles/${system}/${role}` : `/admin/roles/${system}`;
}

/** AC-2: "8 people", "1 person", "No one yet". */
export function peopleWords(count: number): string {
  if (count === 0) return 'No one yet';
  return count === 1 ? '1 person' : `${count} people`;
}

/** AC-2: "11 roles". */
export function roleCountWords(count: number): string {
  return count === 1 ? '1 role' : `${count} roles`;
}

/** AC-2: a search matches the name or the description, ignoring case. */
export function matchRoles(roles: RoleSummary[], q: string): RoleSummary[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return roles;
  return roles.filter(
    (r) => r.name.toLowerCase().includes(needle) || r.description.toLowerCase().includes(needle),
  );
}

/** The number of permission keys in the system (umbrella Value sourcing: Permissions total). */
export function permissionTotal(data: RolesData): number {
  return data.groups.reduce((sum, g) => sum + g.permissions.length, 0);
}

/** AC-3: a role's saved allowed keys (locked Always on cells count, Always off don't). */
export function allowedCount(data: RolesData, role: string): number {
  return data.cells[role]?.length ?? 0;
}

/** AC-3: the one line help under the description. */
export function roleHelp(role: RoleSummary, data: RolesData): string {
  if (!data.supportsCustomRoles) {
    return `${systemLabel(data.system)} sets what each role can do in its own app. You can give these roles to people here.`;
  }
  return role.builtIn
    ? `Comes with ${systemLabel(data.system)}. You can change its permissions, not delete it.`
    : data.system === 'VRMS'
      ? // Child 0002, AC-31: the shared mobile app keeps Mechanic and Chief mechanic only
        'A custom role. You can rename or delete it. Works in the browser. The mobile app is for Mechanics and Chief mechanics.'
      : 'A custom role. You can rename or delete it.';
}

/**
 * The page's data in the matrix shape the draft rules (`matrixDraft.ts`) and the save already use,
 * so a draft keyed `role|key` works on the Roles page unchanged.
 */
export function toMatrix(data: RolesData): PermissionMatrix {
  return {
    system: data.system,
    version: data.version,
    roles: data.roles.map((r) => ({ code: r.code, name: r.name })),
    permissions: data.groups.flatMap((g) =>
      g.permissions.map((p) => ({
        key: p.key,
        label: p.label,
        group: g.name,
        description: p.description,
        lockedRoles: p.lockedRoles,
      })),
    ),
    grants: data.cells,
    canEdit: data.canEdit,
  };
}

/** AC-4: a group's "allowed/total" and its folded preview, from the shown values (draft first). */
export function groupSummary(
  matrix: PermissionMatrix,
  draft: MatrixDraft,
  role: string,
  permissions: { key: string; label: string }[],
): { allowed: number; total: number; preview: string } {
  const on = permissions.filter((p) => shownValue(matrix, draft, role, p.key)).map((p) => p.label);
  return { allowed: on.length, total: permissions.length, preview: previewOf(on) };
}

/** "See every ticket, Assign mechanics and 6 more"; "None" when nothing is on. */
export function previewOf(labels: string[]): string {
  if (labels.length === 0) return 'None';
  if (labels.length <= 2) return labels.join(' and ');
  return `${labels[0]}, ${labels[1]} and ${labels.length - 2} more`;
}

/** The draft entries of one role: its bubble count (AC-7). */
export function draftCount(draft: MatrixDraft, role: string): number {
  return Object.keys(draft).filter((id) => id.startsWith(`${role}|`)).length;
}

/** Names joined for a sentence: "A", "A and B", "A, B and C". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// ---- ceilings (suite spec 0024) ----------------------------------------------------------------

/** AC-8: the role can't be changed at all. */
export function allLocked(data: RolesData, role: string): boolean {
  return data.blocked?.[role] === 'ALL_LOCKED';
}

/** AC-7: why this cell has no switch, or null. Read from the answer, never worked out here. */
export function blockReason(data: RolesData, role: string, key: string): BlockReason | null {
  const entry = data.blocked?.[role];
  if (entry === 'ALL_LOCKED') return 'LOCKED';
  const reason = entry?.[key];
  if (reason) return reason;
  const permission = data.groups.flatMap((g) => g.permissions).find((p) => p.key === key);
  return permission?.lockedRoles.includes(role) ? 'LOCKED' : null;
}

/** AC-8: the words a blocked cell shows in place of its switch. */
export function blockedWords(reason: BlockReason, on: boolean): string {
  if (reason === 'LOCKED') return on ? 'Always on' : 'Always off';
  if (on) return 'On, will be turned off';
  return reason === 'ADMIN_ONLY' ? 'Admin only' : 'Not part of this role';
}

// ---- saving (child 0001, AC-7 to AC-12) -------------------------------------------------------

/** What a read of the role data did to the draft. */
export type DraftCheck = {
  kept: MatrixDraft;
  /** Entries on a role that is no longer live, by role code. */
  deleted: Record<string, number>;
  /** Entries on a cell that is blocked now (`role|key`). */
  locked: string[];
};

/**
 * AC-11: run on every read (load, after a save, after a conflict). Keeps the entries whose saved
 * value still differs from the draft (their `from` still matches the server), drops entries on a
 * role that isn't live, on a key that is gone, and on a cell that is blocked now.
 */
export function checkDraft(data: RolesData, draft: MatrixDraft): DraftCheck {
  const live = new Set(data.roles.map((r) => r.code));
  const permissions = new Map(data.groups.flatMap((g) => g.permissions).map((p) => [p.key, p]));
  const out: DraftCheck = { kept: {}, deleted: {}, locked: [] };
  for (const [id, to] of Object.entries(draft)) {
    const [role, key] = id.split('|');
    if (!live.has(role)) {
      out.deleted[role] = (out.deleted[role] ?? 0) + 1;
      continue;
    }
    const permission = permissions.get(key);
    if (!permission) continue;
    if (blockReason(data, role, key)) {
      out.locked.push(id);
      continue;
    }
    if ((data.cells[role]?.includes(key) ?? false) !== to) out.kept[id] = to;
  }
  return out;
}

export const deletedCount = (check: DraftCheck) => Object.values(check.deleted).reduce((sum, n) => sum + n, 0);

/** AC-12: the draft as stored, each entry with the saved value it started from. */
export function storedChanges(draft: MatrixDraft): DraftChange<boolean>[] {
  return Object.entries(draft).map(([key, to]) => ({ key, from: !to, to }));
}

export function draftFromStored(changes: DraftChange<boolean>[]): MatrixDraft {
  const draft: MatrixDraft = {};
  for (const c of changes) if (typeof c.to === 'boolean') draft[c.key] = c.to;
  return draft;
}

/**
 * AC-12: the server value a stored entry is checked against. An entry on a role that is no longer
 * live counts as fitting, so the read rule (AC-11) drops just it with its own toast instead of
 * clearing the whole draft.
 */
export function storedCurrent(data: RolesData, id: string, change: DraftChange<boolean>): boolean | undefined {
  const [role, key] = id.split('|');
  if (!data.roles.some((r) => r.code === role)) return change.from;
  if (!data.groups.some((g) => g.permissions.some((p) => p.key === key))) return undefined;
  return data.cells[role]?.includes(key) ?? false;
}

/**
 * AC-10: Reset to defaults on a built in role. Every cell that isn't blocked is set to its catalog default
 * (`defaultRoles`): a saved value that differs becomes a draft entry, a draft entry away from the
 * default goes. `changed` is false when the role already shows its defaults.
 */
export function resetToDefaults(
  data: RolesData,
  draft: MatrixDraft,
  role: string,
): { draft: MatrixDraft; changed: boolean } {
  const next = { ...draft };
  let changed = false;
  for (const p of data.groups.flatMap((g) => g.permissions)) {
    if (blockReason(data, role, p.key)) continue;
    const id = cellId(role, p.key);
    const saved = data.cells[role]?.includes(p.key) ?? false;
    const target = p.defaultRoles.includes(role);
    const shown = draft[id] ?? saved;
    if (shown !== target) changed = true;
    if (saved === target) delete next[id];
    else next[id] = target;
  }
  return { draft: next, changed };
}

// ---- the group switch -------------------------------------------------------------------------

export type GroupSwitchState = 'on' | 'off' | 'mixed';

/**
 * A group's switch for one role: `state` over the cells that can change (null when none can), and
 * how many are blocked. Blocked cells never count toward the state, so a group whose free cells
 * are all on reads as on and the next press turns them off.
 */
export function groupSwitch(
  data: RolesData,
  draft: MatrixDraft,
  role: string,
  permissions: { key: string }[],
): { state: GroupSwitchState | null; locked: number } {
  const free = permissions.filter((p) => !blockReason(data, role, p.key));
  const on = free.filter((p) => draft[cellId(role, p.key)] ?? data.cells[role]?.includes(p.key) ?? false).length;
  const locked = permissions.length - free.length;
  if (free.length === 0) return { state: null, locked };
  return { state: on === free.length ? 'on' : on === 0 ? 'off' : 'mixed', locked };
}

/** "2 locked" beside the group's name, "All locked", or null when every cell can change. */
export function lockedWords(locked: number, total: number): string | null {
  if (locked === 0) return null;
  return locked === total ? 'All locked' : `${locked} locked`;
}

/** A group's permissions split by subgroup, in catalog order. */
export type Subgroup<P> = { name: string; permissions: P[] };

/**
 * A group's subgroups in the order their first key comes, or null when the group has none (its
 * header then carries the switch). A key without one, which welinc-auth refuses, gets "Other".
 */
export function subgroupsOf<P extends { subgroup?: string | null }>(permissions: P[]): Subgroup<P>[] | null {
  if (!permissions.some((p) => p.subgroup)) return null;
  const list: Subgroup<P>[] = [];
  for (const p of permissions) {
    const name = p.subgroup || 'Other';
    let sub = list.find((s) => s.name === name);
    if (!sub) {
      sub = { name, permissions: [] };
      list.push(sub);
    }
    sub.permissions.push(p);
  }
  return list;
}

/**
 * Pressing a group's switch, or a subgroup's when `subgroup` is set: off or mixed turns on every
 * cell that can change, on turns them all off. Blocked cells are left alone, and a cell back at its
 * saved value leaves the draft. A group with subgroups has no switch of its own, so pressing it by
 * name alone changes nothing.
 */
export function toggleGroup(
  data: RolesData,
  draft: MatrixDraft,
  role: string,
  group: string,
  subgroup?: string,
): MatrixDraft {
  const all = data.groups.find((g) => g.name === group)?.permissions ?? [];
  const subs = subgroupsOf(all);
  if (subs && subgroup === undefined) return draft;
  const permissions = subs ? (subs.find((s) => s.name === subgroup)?.permissions ?? []) : all;
  const { state } = groupSwitch(data, draft, role, permissions);
  if (state === null) return draft;
  const target = state !== 'on';
  const next = { ...draft };
  for (const p of permissions) {
    if (blockReason(data, role, p.key)) continue;
    const id = cellId(role, p.key);
    if ((data.cells[role]?.includes(p.key) ?? false) === target) delete next[id];
    else next[id] = target;
  }
  return next;
}

/** AC-7: the bar's sub line, "Chief mechanic and Parts clerk · affects 8 people". */
export function barSubline(touched: RoleSummary[]): string | undefined {
  if (touched.length === 0) return undefined;
  const people = touched.reduce((sum, r) => sum + r.peopleCount, 0);
  const reach = people > 0 ? `affects ${people === 1 ? '1 person' : `${people} people`}` : 'no one holds it yet';
  return `${joinNames(touched.map((r) => r.name))} · ${reach}`;
}

/** A person's first name for the faces line. */
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * AC-8, AC-9: "Ramon, Alfredo and 6 more" from up to three holders read for the role and its
 * `peopleCount`. Up to three people are all named; more name the first two. Null when no names
 * came back (the read failed), so the caller words it with the count instead.
 */
export function holderNames(names: string[], count: number): string | null {
  if (names.length === 0 || count === 0) return null;
  const firsts = names.map(firstName);
  if (count <= 3 && firsts.length >= count) return joinNames(firsts.slice(0, count));
  const shown = firsts.slice(0, 2);
  return `${shown.join(', ')} and ${count - shown.length} more`;
}

/** AC-8: the line at the bottom of the change list for one role. */
export function reachLine(role: RoleSummary, names: string[], system: SystemCode): string {
  if (role.peopleCount === 0) return `No one holds ${role.name} yet`;
  const who = holderNames(names, role.peopleCount);
  const subject = who ?? (role.peopleCount === 1 ? '1 person' : `${role.peopleCount} people`);
  const verb = role.peopleCount === 1 ? 'gets' : 'get';
  return `${subject} ${verb} this the next time they open ${systemLabel(system)}`;
}

const changeWords = (n: number) => (n === 1 ? '1 change' : `${n} changes`);

/** AC-11, AC-12: the page's toasts and messages, in one place so the tests read the same words. */
export const rolesCopy = {
  saved: (n: number, system: SystemCode) => `Saved ${changeWords(n)} to ${systemLabel(system)} roles.`,
  stale: (system: SystemCode) =>
    `Someone saved ${systemLabel(system)} roles while you were editing. Your changes that still apply are kept. Check them and save again.`,
  deleted: (n: number) =>
    n === 1
      ? '1 change to a role that was deleted was removed from your draft.'
      : `${n} changes to a role that was deleted were removed from your draft.`,
  unknownRole: (names: string[]) =>
    `${joinNames(names)} ${names.length === 1 ? 'was' : 'were'} deleted, so ${names.length === 1 ? 'its' : 'their'} changes were removed from your draft.`,
  locked: (items: string[]) =>
    `${joinNames(items)} can't be changed any more, so ${items.length === 1 ? 'it was' : 'they were'} removed from your draft.`,
  draftOutOfDate: (system: SystemCode) => `Your saved draft for ${systemLabel(system)} roles was out of date, so it was cleared.`,
  /** AC-12: what the leaving toast names: the one role, or "[system] roles". */
  draftName: (touched: RoleSummary[], system: SystemCode) =>
    touched.length === 1 ? touched[0].name : `${systemLabel(system)} roles`,
};

// ---- the permission filter (AC-5) -------------------------------------------------------------

type Group = RolesData['groups'][number];

/** AC-5: the groups and rows whose label or description holds the text, ignoring case. */
export function filterGroups(groups: Group[], q: string): Group[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return groups;
  return groups
    .map((g) => ({
      ...g,
      permissions: g.permissions.filter(
        (p) => p.label.toLowerCase().includes(needle) || p.description.toLowerCase().includes(needle),
      ),
    }))
    .filter((g) => g.permissions.length > 0);
}

// ---- People and Add people (AC-13, AC-14) -----------------------------------------------------

/** The person's role row in this system with this code: "Since" and "Until" read from it. */
export function heldRole(person: ManagedPerson, system: SystemCode, code: string) {
  return person.roles.find((r) => r.system === system && r.role === code) ?? null;
}

/** AC-14: a candidate's role in the system now, and whether it is temporary (can't be moved). */
export function candidateRole(
  person: ManagedPerson,
  system: SystemCode,
  roles: RoleSummary[],
): { name: string; temporaryUntil: string | null } {
  const own = person.roles.filter((r) => r.system === system);
  const temporary = own.find((r) => r.temporaryUntil);
  const names = own.map((r) => roles.find((x) => x.code === r.role)?.name ?? titleCase(r.role));
  return { name: joinNames(names), temporaryUntil: temporary?.temporaryUntil ?? null };
}

/** "CHIEF_MECHANIC" as "Chief mechanic", for a code the page has no name for. */
export function titleCase(code: string): string {
  const words = code.toLowerCase().split('_').filter(Boolean).join(' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** AC-14: "3 people now have Chief mechanic.", "1 person now has Chief mechanic." */
export function movedWords(n: number, role: string): string {
  return n === 1 ? `1 person now has ${role}.` : `${n} people now have ${role}.`;
}

// ---- History (AC-15) --------------------------------------------------------------------------

/** AC-15: what happened, in words after the actor's name. */
export function historyWords(item: RoleHistoryItem): string {
  switch (item.kind) {
    case 'PERMISSION': {
      const label = `“${item.label ?? item.key ?? ''}”`;
      if (item.after === true) return `added ${label}`;
      if (item.before === true) return `removed ${label}`;
      return `listed ${label} as off`;
    }
    case 'CREATED':
      return item.fromValue ? `created the role from ${item.fromValue}` : 'created the role';
    case 'RENAMED':
      return `renamed it from ${item.fromValue ?? ''} to ${item.toValue ?? ''}`;
    case 'DESCRIBED':
      return 'changed the description';
    case 'DELETED':
      return 'deleted the role';
  }
}

// ---- the spreadsheet (AC-16) ------------------------------------------------------------------

/** One CSV cell: always quoted; a leading `=`, `+`, `-` or `@` gets a `'` so it stays text. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * AC-16: every role by every permission from the saved data (never the draft). Columns Group,
 * Permission, Description, then one per live role in list order; a last row "People".
 */
export function rolesCsv(data: RolesData): string {
  const header = ['Group', 'Permission', 'Description', ...data.roles.map((r) => (r.builtIn ? r.name : `${r.name} (custom)`))];
  const rows = data.groups.flatMap((g) =>
    g.permissions.map((p) => [
      g.name,
      p.label,
      p.description,
      ...data.roles.map((r) => (data.cells[r.code]?.includes(p.key) ? 'Yes' : 'No')),
    ]),
  );
  const people = ['People', '', '', ...data.roles.map((r) => String(r.peopleCount))];
  return [header, ...rows, people].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/** AC-16: `welinc-vrms-roles-2026-11-25.csv`, on the viewer's local date. */
export function csvFileName(system: SystemCode, now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `welinc-${system.toLowerCase()}-roles-${day}.csv`;
}

// ---- custom roles (child 0002, AC-20 to AC-26) ------------------------------------------------

/** AC-22: the most live custom roles a system can have (welinc-auth `CUSTOM_ROLE_LIMIT`). */
export const CUSTOM_ROLE_LIMIT = 20;
export const ROLE_NAME_MAX = 40;
export const ROLE_DESCRIPTION_MAX = 200;

/** AC-22: the name problem the server would answer, or null. The name is trimmed first. */
export function roleNameProblem(raw: string): string | null {
  const name = raw.trim();
  if (name.length < 2 || name.length > ROLE_NAME_MAX) return 'Name needs 2 to 40 characters.';
  // The code is made from A to Z and 0 to 9 only (umbrella rules), so the name needs one of them
  if (!/[A-Z0-9]/.test(name.toUpperCase())) return 'Use letters or numbers in the name.';
  return null;
}

/** AC-22: a live role (built in or custom) already has this name, ignoring case. */
export function nameTaken(roles: RoleSummary[], raw: string, except?: string): boolean {
  const name = raw.trim().toLowerCase();
  return roles.some((r) => r.code !== except && r.name.toLowerCase() === name);
}

/** AC-22: New role and Duplicate are disabled at the limit. */
export function atCustomRoleLimit(data: RolesData): boolean {
  return data.roles.filter((r) => !r.builtIn).length >= CUSTOM_ROLE_LIMIT;
}

/** AC-21: "Copy of [role]", cut to 40 characters (trimmed, so the cut never ends in a space). */
export function duplicateName(role: string): string {
  return `Copy of ${role}`.slice(0, ROLE_NAME_MAX).trim();
}

/** AC-20: the source has unsaved changes in the draft, which aren't copied. */
export function sourceHasDraft(draft: MatrixDraft, from: string): boolean {
  return draftCount(draft, from) > 0;
}

/** AC-25: the draft without the entries of a deleted role. */
export function dropRoleFromDraft(draft: MatrixDraft, role: string): MatrixDraft {
  return Object.fromEntries(Object.entries(draft).filter(([id]) => !id.startsWith(`${role}|`)));
}

/** Live roles as the server orders them: built in first as served, then custom by name. */
function ordered(roles: RoleSummary[]): RoleSummary[] {
  const custom = roles
    .filter((r) => !r.builtIn)
    .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  return [...roles.filter((r) => r.builtIn), ...custom];
}

/** AC-20, AC-23: the page's data with a just created role, its cells and the new version. */
export function withCreatedRole(data: RolesData, created: { role: RoleSummary; cells: string[]; version: number }): RolesData {
  return {
    ...data,
    version: created.version,
    roles: ordered([...data.roles.filter((r) => r.code !== created.role.code), created.role]),
    cells: { ...data.cells, [created.role.code]: created.cells },
  };
}

/** AC-24: the page's data with a renamed or described role (a rename can move it in the list). */
export function withUpdatedRole(data: RolesData, role: RoleSummary): RolesData {
  return { ...data, roles: ordered(data.roles.map((r) => (r.code === role.code ? { ...r, ...role } : r))) };
}

/** AC-20 to AC-25: the custom role toasts and dialog lines. */
export const customRoleCopy = {
  created: (name: string, source: string) => `${name} created from ${source}.`,
  renamed: (name: string) => `Renamed to ${name}.`,
  described: 'Description saved.',
  deleted: (name: string) => `${name} deleted.`,
  taken: (name: string, system: SystemCode) => `There's already a role called ${name} in ${systemLabel(system)}.`,
  limit: (system: SystemCode) =>
    `${systemLabel(system)} has ${CUSTOM_ROLE_LIMIT} custom roles, the most it can have. Delete one to make another.`,
  draftNotCopied: (source: string) => `Unsaved changes on ${source} aren't copied.`,
  adminOnlyDropped: (n: number) =>
    n === 1 ? "1 Admin only permission won't be copied." : `${n} Admin only permissions won't be copied.`,
  stillHeld: (n: number, role: string) => (n === 1 ? `1 person still has ${role}` : `${n} people still have ${role}`),
  /** AC-25: the Delete dialog's line when people waiting for deletion still hold the role. */
  graceHolders: (k: number) =>
    k === 1
      ? '1 person waiting for deletion keeps it until their deletion completes; if they are restored, they come back without it.'
      : `${k} people waiting for deletion keep it until their deletion completes; if one is restored, they come back without it.`,
  /** AC-31: the help line's extra sentence for a custom VRMS role. */
  browserOnly: 'Works in the browser. The mobile app is for Mechanics and Chief mechanics.',
};

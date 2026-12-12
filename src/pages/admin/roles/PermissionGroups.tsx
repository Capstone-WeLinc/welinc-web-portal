import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronRight, Lock, Search, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { BlockReason, PermissionMatrix, RolesData } from "@/lib/adminApi";
import { cn } from "@/lib/utils";
import {
  cellId,
  shownValue,
  type MatrixDraft,
} from "../permissions/matrixDraft";
import { GroupSwitch } from "./GroupSwitch";
import {
  allLocked,
  blockedWords,
  blockReason,
  filterGroups,
  groupSummary,
  groupSwitch,
  lockedWords,
  subgroupsOf,
} from "./rolesRules";

const FILTER_DELAY_MS = 300;

/**
 * Suite spec 0018, child 0001 AC-4 and AC-6: one role's permissions in catalog groups that fold.
 * Every group and subgroup starts folded (the parent remounts this per role); each header shows
 * "x of y on" and keeps its switch, so a whole group or subgroup can change without opening it. Each
 * row has its description under the label and a switch labelled by the label; a blocked cell says
 * why in words instead (suite spec 0024, AC-8); a changed row is marked "Not saved". A viewer who can't edit reads
 * "On" or "Off" instead of switches. "Find a permission" (AC-5) keeps only matching rows and opens
 * their groups while it holds text; the folds underneath stay as they were, so clearing it brings
 * them back. The text lives here only, never in the address or the draft. Each header also has a
 * switch for the whole group (`toggleGroup`), beside the fold button and never inside it. A group
 * whose keys have subgroups (Tickets) has no switch on its header: each subgroup has a small
 * heading inside the fold with its own switch instead, so one press never takes in the whole group.
 * Every switch is hidden while the filter holds text, since it would change rows you can't see.
 */
export function PermissionGroups({
  data,
  matrix,
  role,
  draft,
  onToggle,
  onToggleGroup,
  onMakeCustom,
}: {
  data: RolesData;
  matrix: PermissionMatrix;
  role: string;
  draft: MatrixDraft;
  onToggle: (key: string) => void;
  /** Turns a whole group, or one subgroup of it, on or off in the draft. */
  onToggleGroup: (group: string, subgroup?: string) => void;
  /** Opens New role from this role; set only when the viewer can make one now. */
  onMakeCustom?: () => void;
}) {
  // Every group and subgroup starts folded; a fold key is the group name, or "group/subgroup"
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const foldKeys = data.groups.flatMap((g) => [
    g.name,
    ...(subgroupsOf(g.permissions) ?? []).map((sub) => foldKey(g.name, sub.name)),
  ]);
  const allOpen = foldKeys.every((k) => open.has(k));
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const filterId = useId();

  useEffect(() => {
    const timer = window.setTimeout(() => setQ(text.trim()), FILTER_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  const filtering = q !== "";
  const switches = matrix.canEdit && !filtering && !allLocked(data, role);
  const groups = filterGroups(data.groups, q);
  const clear = () => {
    setText("");
    setQ("");
  };

  const flip = (name: string) =>
    setOpen((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-80">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <label htmlFor={filterId} className="sr-only">
            Find a permission
          </label>
          <input
            id={filterId}
            type="search"
            placeholder="Find a permission"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (e.target.value.trim() === "") setQ("");
            }}
            className="h-10 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-base-input text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden max-sm:h-11 md:text-body"
          />
        </div>
        {!filtering && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() =>
              setOpen(
                allOpen ? new Set() : new Set(foldKeys),
              )
            }
          >
            {allOpen ? "Close all" : "Open all"}
          </Button>
        )}
      </div>
      {filtering && groups.length === 0 ? (
        <div
          role="status"
          className="flex flex-col items-start gap-3 rounded-xl bg-card p-5 shadow-card"
        >
          <span className="flex size-10 items-center justify-center rounded-lg bg-muted text-muted-strong">
            <SearchX className="size-5" aria-hidden="true" />
          </span>
          <p className="text-body font-semibold break-words text-foreground">
            No permission matches “{q}”
          </p>
          <Button variant="outline" size="sm" onClick={clear}>
            Clear
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((group) => (
            <Group
              key={group.name}
              name={group.name}
              permissions={group.permissions}
              all={
                data.groups.find((g) => g.name === group.name)?.permissions ??
                group.permissions
              }
              data={data}
              matrix={matrix}
              role={role}
              draft={draft}
              reasonFor={(key) => blockReason(data, role, key)}
              onMakeCustom={onMakeCustom}
              open={filtering || open.has(group.name)}
              onFlip={() => (filtering ? undefined : flip(group.name))}
              subOpen={(sub) => filtering || open.has(foldKey(group.name, sub))}
              onSubFlip={(sub) => (filtering ? undefined : flip(foldKey(group.name, sub)))}
              onToggle={onToggle}
              onPress={
                switches
                  ? (subgroup?: string) => onToggleGroup(group.name, subgroup)
                  : undefined
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}

type Permission = RolesData["groups"][number]["permissions"][number];

const foldKey = (group: string, subgroup: string) => `${group}/${subgroup}`;

/** "4 of 9 on": a fold's count beside its name, shown whether it is open or not. */
function OnCount({ allowed, total }: { allowed: number; total: number }) {
  return (
    <span aria-hidden="true" className="w-24 shrink-0 text-right text-caption whitespace-nowrap text-muted-strong tabular-nums">
      {allowed} of {total} on
    </span>
  );
}

function Group({
  name,
  permissions,
  all,
  data,
  matrix,
  role,
  draft,
  open,
  onFlip,
  subOpen,
  onSubFlip,
  onToggle,
  reasonFor,
  onMakeCustom,
  onPress,
}: {
  name: string;
  permissions: Permission[];
  /** The whole group, for "allowed/total" and the preview while the filter hides rows. */
  all: Permission[];
  data: RolesData;
  matrix: PermissionMatrix;
  role: string;
  draft: MatrixDraft;
  open: boolean;
  onFlip: () => void;
  /** Whether a subgroup's fold is open, and its press. */
  subOpen: (subgroup: string) => boolean;
  onSubFlip: (subgroup: string) => void;
  onToggle: (key: string) => void;
  reasonFor: (key: string) => BlockReason | null;
  onMakeCustom?: () => void;
  /**
   * Presses the group's switch, or a subgroup's (by name); left out for a viewer who can't edit
   * and while filtering, which hides every switch.
   */
  onPress?: (subgroup?: string) => void;
}) {
  const bodyId = useId();
  const lockedId = useId();
  const summary = groupSummary(matrix, draft, role, all);
  const whole = onPress ? groupSwitch(data, draft, role, all) : null;
  const locked = whole ? lockedWords(whole.locked, all.length) : null;
  // Built from the full group, so a subgroup's switch and count never follow the filter
  const subgroups = subgroupsOf(all);
  const shown = subgroups
    ?.map((sub) => ({
      ...sub,
      rows: permissions.filter((p) => sub.permissions.includes(p)),
    }))
    .filter((sub) => sub.rows.length > 0);
  const row = (p: Permission) => (
    <Row
      key={p.key}
      label={p.label}
      description={p.description}
      blocked={reasonFor(p.key)}
      onMakeCustom={onMakeCustom}
      value={shownValue(matrix, draft, role, p.key)}
      changed={draft[cellId(role, p.key)] !== undefined}
      editable={matrix.canEdit}
      onToggle={() => onToggle(p.key)}
    />
  );
  return (
    <section
      aria-label={name}
      className="overflow-hidden rounded-xl bg-card shadow-card"
    >
      <div className="flex items-center transition-colors hover:bg-accent">
        <h3 className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={onFlip}
            className="flex min-h-14 w-full items-start gap-3 px-5 py-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <ChevronRight
              aria-hidden="true"
              className={cn(
                "mt-0.75 mr-1 size-4 shrink-0 text-muted-strong transition-transform duration-(--duration-fold) ease-enter motion-reduce:transition-none",
                open && "rotate-90",
              )}
            />
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex items-center gap-3">
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5">
                  <span className="text-group text-foreground">{name}</span>
                  {locked && (
                    <span
                      aria-hidden="true"
                      className="flex items-center gap-1 text-caption font-normal text-muted-strong"
                    >
                      <Lock className="size-3 shrink-0" />
                      <span id={lockedId}>{locked}</span>
                    </span>
                  )}
                </span>
                <OnCount allowed={summary.allowed} total={summary.total} />
                <span className="sr-only">
                  , {summary.allowed} of {summary.total} allowed
                  {locked && `, ${locked.toLowerCase()}`}
                </span>
              </span>
              {!open && (
                <span className="truncate text-small text-muted-foreground">
                  {summary.preview}
                </span>
              )}
            </span>
          </button>
        </h3>
        {whole && (
          // Kept when nothing can change, and on a group with subgroups (whose switches sit on
          // each subgroup), so the meters line up from group to group
          <div className="flex w-16 shrink-0 items-center">
            {whole.state && !subgroups && (
              <GroupSwitch
                state={whole.state}
                label={`All ${name} permissions`}
                describedBy={locked ? lockedId : undefined}
                onPress={() => onPress?.()}
              />
            )}
          </div>
        )}
      </div>
      <div
        id={bodyId}
        className="fold"
        data-open={open || undefined}
        inert={!open}
      >
        <div className="min-h-0 overflow-hidden">
          {shown ? (
            shown.map((sub) => (
              <SubgroupSection
                key={sub.name}
                name={sub.name}
                all={sub.permissions}
                data={data}
                matrix={matrix}
                role={role}
                draft={draft}
                open={subOpen(sub.name)}
                onFlip={() => onSubFlip(sub.name)}
                onPress={onPress ? () => onPress(sub.name) : undefined}
              >
                {sub.rows.map(row)}
              </SubgroupSection>
            ))
          ) : (
            <ul className="divide-y divide-divider border-t border-divider">
              {permissions.map(row)}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * A subgroup inside a group's fold, folded at first: a heading button (chevron, name, "x of y on",
 * how many are locked) that opens its rows, and beside it, never inside it, the subgroup's own
 * switch (draft only, skips blocked cells, none when nothing in it can change).
 */
function SubgroupSection({
  name,
  all,
  data,
  matrix,
  role,
  draft,
  open,
  onFlip,
  onPress,
  children,
}: {
  name: string;
  /** Every key of the subgroup, whatever the filter shows. */
  all: Permission[];
  data: RolesData;
  matrix: PermissionMatrix;
  role: string;
  draft: MatrixDraft;
  open: boolean;
  onFlip: () => void;
  onPress?: () => void;
  children: ReactNode;
}) {
  const bodyId = useId();
  const lockedId = useId();
  const summary = groupSummary(matrix, draft, role, all);
  const sub = onPress ? groupSwitch(data, draft, role, all) : null;
  const locked = sub ? lockedWords(sub.locked, all.length) : null;
  return (
    <section aria-label={name} className="border-t border-divider">
      <div className="flex items-center gap-3 bg-table-head pr-5 transition-colors hover:bg-accent">
        <h4 className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={onFlip}
            className="flex min-h-11 w-full items-center gap-2.5 py-2 pl-13 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-sm:pl-5"
          >
            <ChevronRight
              aria-hidden="true"
              className={cn(
                "size-3.5 shrink-0 text-muted-strong transition-transform duration-(--duration-fold) ease-enter motion-reduce:transition-none",
                open && "rotate-90",
              )}
            />
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <span className="text-small font-semibold break-words text-foreground">{name}</span>
              {locked && (
                <span aria-hidden="true" className="flex items-center gap-1 text-caption font-normal text-muted-strong">
                  <Lock className="size-3 shrink-0" />
                  <span id={lockedId}>{locked}</span>
                </span>
              )}
            </span>
            <OnCount allowed={summary.allowed} total={summary.total} />
            <span className="sr-only">
              , {summary.allowed} of {summary.total} allowed
              {locked && `, ${locked.toLowerCase()}`}
            </span>
          </button>
        </h4>
        {sub?.state && onPress && (
          <GroupSwitch
            state={sub.state}
            label={`All ${name} permissions`}
            describedBy={locked ? lockedId : undefined}
            onPress={onPress}
          />
        )}
      </div>
      <div id={bodyId} className="fold" data-open={open || undefined} inert={!open}>
        <div className="min-h-0 overflow-hidden">
          <ul className="divide-y divide-divider border-t border-divider">{children}</ul>
        </div>
      </div>
    </section>
  );
}

function Row({
  label,
  description,
  blocked,
  value,
  changed,
  editable,
  onToggle,
  onMakeCustom,
}: {
  label: string;
  description: string;
  blocked: BlockReason | null;
  value: boolean;
  changed: boolean;
  editable: boolean;
  onToggle: () => void;
  onMakeCustom?: () => void;
}) {
  const labelId = useId();
  return (
    <li
      className={cn(
        "flex items-center gap-5 py-2.75 pr-5 pl-13 max-sm:pl-5",
        changed && "bg-draft-row",
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          <span
            id={labelId}
            className="text-body font-medium break-words text-foreground"
          >
            {label}
          </span>
          {changed && (
            <span className="rounded-full bg-draft-tag px-2 py-0.5 text-caption font-semibold text-draft-tag-foreground">
              Not saved
            </span>
          )}
        </p>
        <p className="text-small break-words text-muted-foreground">
          {description}
        </p>
      </div>
      {blocked ? (
        <div className="flex shrink-0 flex-col items-end gap-1 max-sm:max-w-36 max-sm:text-right">
          <span className="flex items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-caption font-normal text-muted-strong">
            <Lock className="size-3 shrink-0" aria-hidden="true" />
            {blockedWords(blocked, value)}
          </span>
          {blocked === "NOT_IN_ROLE" && !value && onMakeCustom && (
            <Button
              variant="link"
              className="h-auto px-0 py-0.5 text-right text-caption whitespace-normal max-sm:min-h-11"
              onClick={onMakeCustom}
            >
              Make a custom role for this
            </Button>
          )}
        </div>
      ) : editable ? (
        <Switch
          aria-labelledby={labelId}
          checked={value}
          onCheckedChange={onToggle}
          className="shrink-0"
        />
      ) : (
        <span
          className={cn(
            "shrink-0 text-body",
            value ? "font-medium text-foreground" : "text-muted-foreground",
          )}
        >
          {value ? "On" : "Off"}
        </span>
      )}
    </li>
  );
}

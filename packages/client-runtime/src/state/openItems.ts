import { isRecentlyResolvedOpenItem, type EnvironmentId, type OpenItem } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

const drafts = Atom.family((_key: string) => Atom.make("").pipe(Atom.setIdleTTL(15 * 60_000)));

export function openItemReplyDraft(environmentId: EnvironmentId, item: OpenItem) {
  return drafts(JSON.stringify([environmentId, item.threadId, item.id, item.updatedAt]));
}

export interface OpenItemGroups {
  readonly open: ReadonlyArray<OpenItem>;
  readonly resolved: ReadonlyArray<OpenItem>;
}

const EMPTY_GROUPS: OpenItemGroups = { open: [], resolved: [] };

export function groupOpenItems(
  items: ReadonlyArray<OpenItem>,
  focusItemId?: string,
): OpenItemGroups {
  if (items.length === 0) return EMPTY_GROUPS;
  return {
    open: items
      .filter((item) => item.status === "open")
      .sort(
        (left, right) =>
          Number(right.id === focusItemId) - Number(left.id === focusItemId) ||
          left.createdAt.localeCompare(right.createdAt),
      ),
    resolved: items
      .filter((item) => item.status !== "open")
      .sort((left, right) => (right.resolvedAt ?? "").localeCompare(left.resolvedAt ?? "")),
  };
}

export function countOpenItems(items: ReadonlyArray<OpenItem> | undefined): number {
  let count = 0;
  for (const item of items ?? []) if (item.status === "open") count += 1;
  return count;
}

export function hasOpenItems(items: ReadonlyArray<OpenItem> | undefined): boolean {
  return items?.some((item) => item.status === "open") ?? false;
}

export function openItemIds(items: ReadonlyArray<OpenItem>): ReadonlySet<string> {
  return new Set(items.flatMap((item) => (item.status === "open" ? [item.id] : [])));
}

export function hasUnseenOpenItem(
  seen: ReadonlySet<string>,
  items: ReadonlyArray<OpenItem>,
): boolean {
  return items.some((item) => item.status === "open" && !seen.has(item.id));
}

export function hasRecentlyResolvedOpenItem(
  items: ReadonlyArray<OpenItem> | undefined,
  nowMs: number,
): boolean {
  return items?.some((item) => isRecentlyResolvedOpenItem(item, nowMs)) ?? false;
}

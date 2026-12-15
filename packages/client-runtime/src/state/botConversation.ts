import {
  EnvironmentId,
  ThreadId,
  type RunId,
  type BotDetail,
  BotFindingDecision,
  isListedThreadLineage,
  isRecentlyResolvedOpenItem,
  type OpenItem,
  type BotMorning,
  type BotSummary,
  type BotWorker,
  type ChatAttachmentId,
  type OrchestrationV2ConversationMessage,
  type OrchestrationV2Run,
  type OrchestrationV2TurnItem,
  type OrchestrationV2ThreadProjection,
  type ScheduledTask,
} from "@t3tools/contracts";
import {
  usageLimitBlockedRun,
  usageLimitRunPresentedAsLatest,
} from "@t3tools/shared/orchestrationV2ThreadError";
import { isNotifyOwnerToolName } from "@t3tools/shared/notifyOwnerTool";
import { isQuietBotReply } from "@t3tools/shared/botQuietReply";
import { slackTextFromCommand } from "@t3tools/shared/slackTextFromCommand";
import { replaceComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import * as DateTime from "effect/DateTime";
import * as Hash from "effect/Hash";
import { Atom } from "effect/reactivity";
import * as Schema from "effect/Schema";
import { msg, mSource, n, part, plural, type M } from "gt-i18n";

import { formatContextWindowTokens } from "../contextWindowTokens.ts";
import { threadKey } from "./entities.ts";
import { threadRuntimeIsActive, type EnvironmentThreadShell } from "./models.ts";
import { countOpenItems, groupOpenItems, hasOpenItems } from "./openItems.ts";
import { resolveThreadActivityTimestamp, sortPinnedThreadsByOrderKey } from "./threadSort.ts";
import { isThreadWorking } from "./threadInbox.ts";
import { derivePendingThreadRequests } from "./threadRequests.ts";
import type { ThreadHistoryMeta } from "./threadHistoryMerge.ts";
import { effectiveSnoozed, hasUnseenRunFailure } from "./threadSettled.ts";
import { hasUnseenCompletion } from "./threadStatus.ts";

export function pinnedBotMenuThreads<
  T extends Pick<
    EnvironmentThreadShell,
    "environmentId" | "id" | "title" | "createdAt" | "pinnedAt" | "pinOrderKey" | "archivedAt"
  >,
>(threads: ReadonlyArray<T>, bots: Parameters<typeof threadsWithoutBotHomes>[1], query = "") {
  const search = query.trim().toLocaleLowerCase();
  return sortPinnedThreadsByOrderKey(
    threadsWithoutBotHomes(threads, bots).filter(
      (thread) =>
        thread.pinnedAt != null &&
        thread.archivedAt == null &&
        thread.title.toLocaleLowerCase().includes(search),
    ),
  );
}

export function threadsWithoutBotHomes<
  T extends { readonly environmentId: EnvironmentId; readonly id: ThreadId },
>(
  threads: ReadonlyArray<T>,
  bots: ReadonlyArray<{
    readonly environmentId: EnvironmentId;
    readonly bot: Pick<BotSummary, "homeThreadId">;
  }>,
) {
  if (bots.length === 0) return threads;
  const homes = new Set(
    bots.map(({ environmentId, bot }) => threadKey({ environmentId, threadId: bot.homeThreadId })),
  );
  return threads.filter(
    (thread) => !homes.has(threadKey({ environmentId: thread.environmentId, threadId: thread.id })),
  );
}

type MainViewBot = { readonly environmentId: EnvironmentId; readonly bot: BotSummary };

type MainViewActivity = {
  readonly attention: "needs-you" | "failed" | "unread" | null;
  readonly activityAt: string | null;
  readonly working: boolean;
};

export type MainViewBotEntry = MainViewBot &
  MainViewActivity & {
    readonly kind: "bot";
    readonly shell: EnvironmentThreadShell | undefined;
  };

export type MainViewEntry =
  | MainViewBotEntry
  | (MainViewActivity & { readonly kind: "thread"; readonly thread: EnvironmentThreadShell });

export type MainViewFilter = "needs-you" | "updates" | "working" | "resolved";

type InboxEntry = MainViewEntry & { readonly items: readonly OpenItem[] };

export function mainViewInbox(
  entries: readonly MainViewEntry[],
  threads: readonly EnvironmentThreadShell[],
  now: string,
) {
  const sections: Record<MainViewFilter, InboxEntry[]> = {
    "needs-you": [],
    updates: [],
    working: [],
    resolved: [],
  };
  const bots = new Map<string, MainViewBotEntry>();
  const activity: MainViewEntry[] = [];
  const parked: MainViewEntry[] = [];
  for (const entry of entries) {
    if (entry.kind === "bot") bots.set(threadKey(mainViewThreadRef(entry)), entry);
    const shell = entry.kind === "bot" ? entry.shell : entry.thread;
    if (shell && effectiveSnoozed(shell, { now })) {
      if (entry.kind === "bot" || shell.pinnedAt != null) {
        parked.push({ ...entry, attention: null, working: false, activityAt: null });
      }
      continue;
    }
    activity.push(entry);
    if (entry.attention === "needs-you") {
      sections["needs-you"].push({ ...entry, items: groupOpenItems(shell?.openItems ?? []).open });
    } else if (entry.attention) {
      sections.updates.push({ ...entry, items: [] });
    }
    if (entry.working) sections.working.push({ ...entry, items: [] });
  }
  const nowMs = Date.parse(now);
  for (const thread of threads) {
    if (thread.archivedAt || !thread.openItems?.length) continue;
    const items = groupOpenItems(thread.openItems).resolved.filter((item) =>
      isRecentlyResolvedOpenItem(item, nowMs),
    );
    const activityAt = items[0]?.resolvedAt;
    if (!activityAt) continue;
    const bot = bots.get(threadKey({ environmentId: thread.environmentId, threadId: thread.id }));
    sections.resolved.push({
      ...(bot ?? { kind: "thread" as const, thread }),
      attention: null,
      working: false,
      activityAt,
      items,
    });
  }
  sections.resolved.sort((left, right) =>
    (right.activityAt ?? "").localeCompare(left.activityAt ?? ""),
  );
  return { ...sections, activity: activity.concat(parked) };
}

export function threadHasMainViewRequest(thread: EnvironmentThreadShell): boolean {
  if (hasOpenItems(thread.openItems) || (thread.pendingGuestMessageCount ?? 0) > 0) return true;
  if (thread.pendingBackgroundTasks?.some((task) => task.needsUserAction)) return true;
  const kind = thread.source.pendingRuntimeRequest?.kind;
  return (
    kind !== undefined &&
    kind !== "auth_refresh" &&
    kind !== "dynamic_tool_call" &&
    threadRuntimeIsActive(thread.runtime)
  );
}

export function isMainViewThreadCandidate(
  thread: EnvironmentThreadShell,
  hasRequest = threadHasMainViewRequest(thread),
): boolean {
  if (thread.archivedAt != null) return false;
  if (hasRequest) return true;
  if (!isListedThreadLineage(thread.lineage)) return false;
  const { creationSource } = thread.source;
  return (
    thread.pinnedAt != null ||
    (thread.lineage.parentThreadId == null &&
      (creationSource === "web" || creationSource === "mobile"))
  );
}

export function mainViewThreadRef(entry: MainViewEntry) {
  return entry.kind === "bot"
    ? { environmentId: entry.environmentId, threadId: entry.bot.homeThreadId }
    : { environmentId: entry.thread.environmentId, threadId: entry.thread.id };
}

export function mainViewRequestLabel(shell: EnvironmentThreadShell | undefined, resolve: M) {
  if (shell?.hasPendingApprovals) return resolve(msg("Needs approval"));
  if (shell?.hasPendingUserInput) return resolve(msg("Needs input"));
  if (shell?.pendingGuestMessageCount) return resolve(msg("Guest request"));
  const count = countOpenItems(shell?.openItems);
  if (count === 0) return null;
  return resolve(
    msg`${plural({ count }, { one: part`${n} open item`, other: part`${n} open items` })}`,
  );
}

export function mainViewEntryDetail(entry: MainViewEntry, resolve: M) {
  const shell = entry.kind === "bot" ? entry.shell : entry.thread;
  if (entry.attention === "needs-you") return mainViewRequestLabel(shell, resolve);
  if (entry.attention === "failed") {
    const error = shell?.source.lastError?.trim();
    return error ? resolve(msg`Failed · ${{ error }}`) : resolve(msg("Failed"));
  }
  if (entry.attention === "unread") {
    const latest =
      entry.kind === "bot" ? entry.bot.lastReply : entry.thread.source.latestVisibleMessage;
    return latest?.text ?? resolve(msg("Unread reply"));
  }
  if (entry.kind !== "bot") return null;
  const status = botThreadShellStatus(entry.shell, entry.bot);
  return status === "missing" || status === "archived" || status === "queue-held"
    ? botThreadShellStatusLabel(status, resolve)
    : null;
}

export function mainViewSearchDetail(
  entry: MainViewEntry,
  query: string,
  context: readonly (string | null | undefined)[],
) {
  const shell = entry.kind === "bot" ? entry.shell : entry.thread;
  const title = entry.kind === "bot" ? entry.bot.name : entry.thread.title;
  const fields = [
    ...(shell?.openItems ?? []).flatMap((item) => (item.status === "open" ? [item.title] : [])),
    shell?.group?.name,
    shell?.branch,
    ...context,
    ...(entry.kind === "bot" ? [entry.bot.lastReply?.text, entry.bot.id, shell?.title] : []),
  ];
  const match = fields.find((field) => field?.toLocaleLowerCase().includes(query));
  if (match) return match;
  return title.toLocaleLowerCase().includes(query) ? "" : null;
}

function mainViewThreadActivity(thread: EnvironmentThreadShell) {
  if (!thread.source.latestRunQuiet) return resolveThreadActivityTimestamp(thread);
  const authored =
    thread.latestUserAuthoredMessageAt === undefined
      ? thread.latestUserMessageAt
      : thread.latestUserAuthoredMessageAt;
  return authored ?? thread.createdAt;
}

function latestOwnerRequestAt(shell: EnvironmentThreadShell | undefined, failed = false) {
  const request = shell?.source.pendingRuntimeRequest;
  let latest: string | null = null;
  let latestMs = -Infinity;
  for (const candidate of [
    request == null ? null : DateTime.formatIso(request.createdAt),
    shell?.pendingUserInputAt,
    failed
      ? (shell?.latestRun?.completedAt ??
        shell?.latestRun?.startedAt ??
        shell?.latestRun?.requestedAt)
      : null,
    ...(shell?.openItems ?? []).flatMap((item) => (item.status === "open" ? [item.updatedAt] : [])),
  ]) {
    if (candidate == null) continue;
    const time = Date.parse(candidate);
    if (time > latestMs) {
      latest = candidate;
      latestMs = time;
    }
  }
  return latest;
}

export function mainViewEntries(input: {
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly bots: ReadonlyArray<MainViewBot>;
}): ReadonlyArray<MainViewEntry> {
  const shells = new Map<string, EnvironmentThreadShell | undefined>();
  for (const { environmentId, bot } of input.bots) {
    shells.set(threadKey({ environmentId, threadId: bot.homeThreadId }), undefined);
  }
  const ranked: Array<{ entry: MainViewEntry; tier: number }> = [];
  for (const thread of input.threads) {
    const key = threadKey({ environmentId: thread.environmentId, threadId: thread.id });
    if (shells.has(key)) {
      shells.set(key, thread);
      continue;
    }
    const requested = threadHasMainViewRequest(thread);
    if (!isMainViewThreadCandidate(thread, requested)) continue;
    if (!requested && thread.pinnedAt == null && thread.settledOverride === "settled") continue;
    const needsYou = botNeedsYou(thread);
    const failed = !needsYou && hasUnseenRunFailure(thread);
    const unread = !needsYou && !failed && hasUnseenCompletion(thread);
    const working = !needsYou && isThreadWorking(thread);
    const attentionAt = needsYou
      ? latestOwnerRequestAt(thread)
      : failed || unread
        ? thread.latestRun?.completedAt
        : null;
    ranked.push({
      tier: needsYou || failed ? 0 : unread ? 1 : working ? 2 : 3,
      entry: {
        kind: "thread",
        thread,
        attention: needsYou ? "needs-you" : failed ? "failed" : unread ? "unread" : null,
        activityAt: attentionAt ?? mainViewThreadActivity(thread),
        working,
      },
    });
  }
  for (const { environmentId, bot } of input.bots) {
    const shell = shells.get(threadKey({ environmentId, threadId: bot.homeThreadId }));
    const status = botThreadShellStatus(shell, bot);
    const unavailable = status === "archived" || status === "missing";
    const failed = status === "failed" && shell !== undefined && hasUnseenRunFailure(shell);
    const needsYou = !unavailable && botNeedsYou(shell);
    const unreadAt =
      !unavailable && !needsYou && !failed && botHasUnreadReply(bot, shell)
        ? (bot.lastReply?.at ?? null)
        : null;
    ranked.push({
      tier: needsYou || failed ? 0 : unreadAt !== null ? 1 : 4,
      entry: {
        environmentId,
        bot,
        kind: "bot",
        shell,
        working: !needsYou && status === "working",
        attention: needsYou ? "needs-you" : failed ? "failed" : unreadAt !== null ? "unread" : null,
        activityAt: needsYou || failed ? latestOwnerRequestAt(shell, failed) : unreadAt,
      },
    });
  }
  return ranked
    .map(({ entry, tier }) => ({
      entry,
      tier,
      time: entry.activityAt === null ? -Infinity : Date.parse(entry.activityAt),
      key:
        entry.kind === "bot"
          ? `bot:${entry.environmentId}:${entry.bot.id}`
          : `thread:${entry.thread.environmentId}:${entry.thread.id}`,
    }))
    .sort(
      (left, right) =>
        left.tier - right.tier ||
        (left.tier === 4 ? 0 : right.time - left.time || left.key.localeCompare(right.key)),
    )
    .map(({ entry }) => entry);
}

export type BotChatItem =
  | {
      readonly kind: "you";
      readonly id: string;
      readonly at: number;
      readonly text: string;
      readonly imageIds: ReadonlyArray<ChatAttachmentId>;
      readonly runId: RunId | null;
      readonly runStatus: OrchestrationV2Run["status"] | null;
    }
  | { readonly kind: "bot"; readonly id: string; readonly at: number; readonly text: string }
  | { readonly kind: "compaction"; readonly id: string; readonly at: number; readonly text: string }
  | {
      readonly kind: "worker";
      readonly id: string;
      readonly at: number;
      readonly threadId: ThreadId;
      readonly title: string;
      readonly status: string | null;
    };

const ACTIVE_RUN_STATUSES: ReadonlySet<string> = new Set([
  "preparing",
  "queued",
  "starting",
  "running",
  "waiting",
]);

function isActiveRunStatus(status: string | null | undefined): boolean {
  return status != null && ACTIVE_RUN_STATUSES.has(status);
}

function botWorkerPriority(worker: BotWorker) {
  if (worker.status === "waiting") return 0;
  return isActiveRunStatus(worker.status) ? 1 : 2;
}

export function orderBotWorkers(workers: ReadonlyArray<BotWorker>) {
  return [...workers]
    .reverse()
    .sort((left, right) => botWorkerPriority(left) - botWorkerPriority(right));
}

export function botScheduleFailed(task: Pick<ScheduledTask, "lastRunStatus" | "lastRunError">) {
  return task.lastRunStatus === "failed" || Boolean(task.lastRunError);
}

export function orderBotSchedules(tasks: ReadonlyArray<ScheduledTask>) {
  const priority = (task: ScheduledTask) => (task.enabled && botScheduleFailed(task) ? 0 : 1);
  return [...tasks].sort((left, right) => priority(left) - priority(right));
}

export function botNeedsYou(
  shell:
    | (Pick<EnvironmentThreadShell, "hasPendingApprovals" | "hasPendingUserInput" | "openItems"> &
        Partial<Pick<EnvironmentThreadShell, "pendingGuestMessageCount" | "source">>)
    | null
    | undefined,
): boolean {
  return Boolean(
    (shell?.hasPendingApprovals &&
      shell.source?.pendingRuntimeRequest?.kind !== "dynamic_tool_call") ||
    shell?.hasPendingUserInput ||
    shell?.pendingGuestMessageCount ||
    hasOpenItems(shell?.openItems),
  );
}

export function botHasUnreadReply(
  bot: Pick<BotSummary, "lastReply">,
  shell: Pick<EnvironmentThreadShell, "lastVisitedAt"> | null | undefined,
): boolean {
  if (!bot.lastReply) return false;
  const replyAt = Date.parse(bot.lastReply.at);
  if (!Number.isFinite(replyAt)) return false;
  const visitedAt = shell?.lastVisitedAt ? Date.parse(shell.lastVisitedAt) : NaN;
  return !Number.isFinite(visitedAt) || replyAt > visitedAt;
}

export function botThreadShellStatus(
  shell: EnvironmentThreadShell | null | undefined,
  bot: Pick<BotSummary, "homeThreadMissing" | "homeThreadArchived" | "homeThreadQueueHeld"> = {},
):
  | "idle"
  | "working"
  | "needs-approval"
  | "needs-input"
  | "failed"
  | "stopped"
  | "missing"
  | "archived"
  | "queue-held" {
  if (bot.homeThreadMissing) return "missing";
  if (bot.homeThreadArchived || shell?.archivedAt != null) return "archived";
  const request = shell?.source.pendingRuntimeRequest?.kind;
  if (request === "user_input") return "needs-input";
  if (request && request !== "auth_refresh" && request !== "dynamic_tool_call")
    return "needs-approval";
  const status = shell?.latestRun?.status;
  if (isActiveRunStatus(status) && !(status === "queued" && bot.homeThreadQueueHeld))
    return "working";
  if (status === "failed") return "failed";
  if (bot.homeThreadQueueHeld) return "queue-held";
  if (status === "interrupted") return "stopped";
  return "idle";
}

const BOT_THREAD_STATUS_LABELS = {
  idle: null,
  working: msg("Working…"),
  "needs-approval": msg("Needs your approval"),
  "needs-input": msg("Needs your input"),
  failed: msg("Failed"),
  stopped: null,
  missing: msg("Home thread missing"),
  archived: msg("Home thread archived"),
  "queue-held": msg("Queue held"),
} as const;

export function botThreadShellStatusLabel(
  status: ReturnType<typeof botThreadShellStatus>,
  resolve: M = mSource,
) {
  const label = BOT_THREAD_STATUS_LABELS[status];
  return label ? resolve(label) : null;
}

type ChatRun = Pick<OrchestrationV2Run, "id" | "status" | "queueHeld">;
type ChatMessage = Pick<
  OrchestrationV2ConversationMessage,
  | "id"
  | "role"
  | "createdBy"
  | "creationSource"
  | "senderThreadId"
  | "scheduledTaskId"
  | "runId"
  | "streaming"
  | "text"
  | "attachments"
  | "createdAt"
  | "notification"
  | "delegatedCompletion"
>;

export function isBotWorking(
  runs: ReadonlyArray<OrchestrationV2Run>,
  turnItems: ReadonlyArray<OrchestrationV2TurnItem> = [],
  sessionError: string | null = null,
): boolean {
  if (usageLimitBlockedRun(runs, turnItems, sessionError) !== null) return false;
  const queueHeld = isBotQueueHeld(runs);
  return runs.some(
    (run) => isActiveRunStatus(run.status) && !(run.status === "queued" && queueHeld),
  );
}

export function isBotQueueHeld(runs: ReadonlyArray<ChatRun>): boolean {
  return runs.some((run) => run.status === "queued" && run.queueHeld === true);
}

export function botConversationStatus(
  projection: OrchestrationV2ThreadProjection,
):
  | { readonly kind: "idle" | "working" | "stopped" | "queue-held" }
  | { readonly kind: "needs-attention"; readonly request: "approval" | "input" }
  | { readonly kind: "failed"; readonly error: string | null } {
  const pending = derivePendingThreadRequests(projection);
  if (pending.approvals.length > 0) return { kind: "needs-attention", request: "approval" };
  if (pending.userInputs.length > 0) return { kind: "needs-attention", request: "input" };
  const sessionError =
    projection.providerSessions.findLast(
      (session) => session.providerInstanceId === projection.thread.providerInstanceId,
    )?.lastError ?? null;
  const usageLimitRun = usageLimitRunPresentedAsLatest(
    projection.runs,
    projection.turnItems,
    sessionError,
  );
  if (isBotWorking(projection.runs, projection.turnItems, sessionError)) return { kind: "working" };
  const queueHeld = isBotQueueHeld(projection.runs);
  const latest =
    usageLimitRun ??
    projection.runs.reduce<OrchestrationV2Run | null>((current, run) => {
      if (queueHeld && run.status === "queued") return current;
      return current === null || run.ordinal > current.ordinal ? run : current;
    }, null);
  if (latest?.status === "interrupted") return { kind: "stopped" };
  if (latest?.status !== "failed") return { kind: queueHeld ? "queue-held" : "idle" };
  const error = projection.turnItems.findLast(
    (item) => item.runId === latest.id && item.type === "error",
  );
  return { kind: "failed", error: error?.type === "error" ? error.failure.message : sessionError };
}

export function botWorkingLabel(
  projection: OrchestrationV2ThreadProjection | null,
  resolve: M = mSource,
) {
  if (projection === null || botConversationStatus(projection).kind !== "working") return null;
  const activeRunIds = new Set(
    projection.runs
      .filter((run) => isActiveRunStatus(run.status) && run.status !== "queued")
      .map((run) => run.id),
  );
  const progress = projection.messages.findLast(
    (message) =>
      message.role === "assistant" &&
      message.runId !== null &&
      activeRunIds.has(message.runId) &&
      message.text.trim().length > 0,
  );
  const line = progress?.text.replace(/\s+/g, " ").trim();
  const working = resolve(msg("Working…"));
  return line ? `${working} · ${line}` : working;
}

export function botChatHistoryStart(
  messages: ReadonlyArray<ChatMessage>,
  hasMoreHistory: boolean,
): number | undefined {
  if (!hasMoreHistory || messages.length === 0) return undefined;
  return Math.min(...messages.map((message) => DateTime.toEpochMillis(message.createdAt)));
}

export function shouldLoadEarlierBotChatHistory(input: {
  readonly hasOwnerMessage: boolean;
  readonly history: Pick<
    ThreadHistoryMeta,
    "hasMoreHistory" | "historyCursor" | "loading" | "error"
  >;
}): boolean {
  return (
    !input.hasOwnerMessage &&
    input.history.hasMoreHistory &&
    input.history.historyCursor !== null &&
    !input.history.loading &&
    input.history.error === null
  );
}

export function botChatRunStatusLabel(
  status: OrchestrationV2Run["status"] | null,
  resolve: M = mSource,
) {
  if (status === "failed") return resolve(msg("Failed"));
  if (status === "interrupted" || status === "cancelled") return resolve(msg("Stopped"));
  if (status === "queued") return resolve(msg("Queued"));
  return null;
}

export function buildBotChat(input: {
  readonly resolve?: M;
  readonly bot: BotSummary;
  readonly since?: number | undefined;
  readonly detail?: BotDetail | null;
  readonly messages: ReadonlyArray<ChatMessage>;
  readonly runs: ReadonlyArray<ChatRun>;
  readonly turnItems: ReadonlyArray<OrchestrationV2TurnItem>;
}): BotChatItem[] {
  const incoming = input.messages.filter(
    (message) =>
      message.role === "user" &&
      !(
        message.createdBy === "agent" &&
        (message.senderThreadId === input.bot.homeThreadId ||
          message.creationSource === "server") &&
        message.text === "/compact"
      ),
  );
  const ownerMessages = incoming.filter(
    (message) =>
      message.createdBy === "user" &&
      message.senderThreadId === undefined &&
      message.scheduledTaskId === undefined,
  );
  const ownerMessageSet = new Set(ownerMessages);
  const ownerRequests: RunId[][] = [];
  let request: RunId[] | null = null;
  for (const message of incoming) {
    if (message.runId === null || message.notification?.source.kind === "monitor") continue;
    const parentRunId = message.delegatedCompletion?.parentRunId;
    if (ownerMessageSet.has(message)) {
      request = [message.runId];
      ownerRequests.push(request);
    } else if (parentRunId !== undefined) {
      ownerRequests.find((runIds) => runIds.includes(parentRunId))?.push(message.runId);
    } else if (message.notification === undefined) {
      request = null;
    } else if (request !== null && !request.includes(message.runId)) {
      request.push(message.runId);
    }
  }
  const compactRunIds = new Set(
    input.messages.flatMap((message) =>
      message.role === "user" && message.text === "/compact" ? (message.runId ?? []) : [],
    ),
  );
  const notifiedRunIds = input.turnItems.flatMap((item) =>
    item.type === "dynamic_tool" &&
    item.status === "completed" &&
    isNotifyOwnerToolName(item.toolName)
      ? (item.runId ?? [])
      : [],
  );
  const runStatusById = new Map(input.runs.map((run) => [run.id, run.status]));
  const activeRunIds = new Set(
    input.runs.filter((run) => isActiveRunStatus(run.status)).map((run) => run.id),
  );
  const finalReplyByRun = new Map<string, ChatMessage>();
  for (const message of input.messages) {
    if (message.role !== "assistant" || message.streaming || message.runId === null) continue;
    if (!activeRunIds.has(message.runId)) finalReplyByRun.set(message.runId, message);
  }
  const notifiedRunIdSet = new Set(notifiedRunIds);
  const quietFollowUpRunIds = new Set(
    ownerRequests.flatMap((runIds) =>
      runIds.slice(1).filter((runId) => {
        const reply = finalReplyByRun.get(runId);
        return !notifiedRunIdSet.has(runId) && reply !== undefined && isQuietBotReply(reply.text);
      }),
    ),
  );
  const ownerReplyRunIds = ownerRequests.flat();
  const replies = [...new Set([...ownerReplyRunIds, ...notifiedRunIds])].flatMap((runId) =>
    compactRunIds.has(runId) || quietFollowUpRunIds.has(runId)
      ? []
      : (finalReplyByRun.get(runId) ?? []),
  );

  const dmSends = input.turnItems.flatMap((item) => {
    if (item.type !== "command_execution" || item.status !== "completed") return [];
    if (item.exitCode !== undefined && item.exitCode !== 0) return [];
    const text = slackTextFromCommand(item.input);
    return text === null ? [] : [{ item, text }];
  });

  const items: BotChatItem[] = [
    ...ownerMessages.map((message) => ({
      kind: "you" as const,
      id: `message:${message.id}`,
      at: DateTime.toEpochMillis(message.createdAt),
      text: withoutInlineImages(message.text),
      imageIds: message.attachments.flatMap((attachment) =>
        attachment.type === "image" ? [attachment.id] : [],
      ),
      runId: message.runId,
      runStatus: message.runId === null ? null : (runStatusById.get(message.runId) ?? null),
    })),
    ...replies.map((message) => ({
      kind: "bot" as const,
      id: `message:${message.id}`,
      at: DateTime.toEpochMillis(message.createdAt),
      text: message.text,
    })),
    ...input.turnItems.flatMap((item) => {
      if (item.type !== "compaction" || item.status !== "completed") return [];
      const sizes =
        item.beforeTokenCount === undefined || item.afterTokenCount === undefined
          ? ""
          : ` · ${formatContextWindowTokens(item.beforeTokenCount)} → ${formatContextWindowTokens(item.afterTokenCount)}`;
      return [
        {
          kind: "compaction" as const,
          id: `compaction:${item.id}`,
          at: DateTime.toEpochMillis(item.completedAt ?? item.updatedAt),
          text: `${(input.resolve ?? mSource)(msg("Context reset"))}${sizes}`,
        },
      ];
    }),
    ...(input.detail?.slackDms ?? [])
      .filter((dm) => input.since === undefined || Date.parse(dm.at) >= input.since)
      .map((dm) => ({
        kind: "you" as const,
        id: `slack-dm:${dm.at}:${(Hash.string(dm.text) >>> 0).toString(36)}`,
        at: Date.parse(dm.at),
        text: dm.text,
        imageIds: [],
        runId: null,
        runStatus: null,
      })),
    ...dmSends.map(({ item, text }) => ({
      kind: "bot" as const,
      id: `slack-send:${item.id}`,
      at: DateTime.toEpochMillis(item.completedAt ?? item.updatedAt),
      text: slackMarkupToMarkdown(text),
    })),
    ...(input.detail?.workers ?? [])
      .filter((worker) => input.since === undefined || Date.parse(worker.createdAt) >= input.since)
      .map((worker) => ({
        kind: "worker" as const,
        id: `worker:${worker.threadId}`,
        at: Date.parse(worker.createdAt),
        threadId: worker.threadId,
        title: worker.title,
        status: worker.status,
      })),
  ];
  return [...items].filter((item) => Number.isFinite(item.at)).sort((a, b) => a.at - b.at);
}

function withoutInlineImages(text: string): string {
  return replaceComposerContextReferences(text, (reference) =>
    reference.image ? "" : reference.label,
  ).trim();
}

export function slackMarkupToMarkdown(text: string): string {
  return text
    .replace(/<(https?:\/\/[^|>\s]+)\|([^>]+)>/g, "[$2]($1)")
    .replace(/<(https?:\/\/[^|>\s]+)>/g, "$1");
}

export type PendingBotOrder = {
  readonly ids: ReadonlyArray<string>;
  readonly source: ReadonlyArray<BotSummary>;
};

export function resolveBotListOrder(
  bots: ReadonlyArray<BotSummary>,
  pending: PendingBotOrder | null,
  saving: boolean,
) {
  if (!pending || (!saving && pending.source !== bots)) return bots.map((bot) => bot.id);
  return [
    ...pending.ids.filter((id) => bots.some((bot) => bot.id === id)),
    ...bots.filter((bot) => !pending.ids.includes(bot.id)).map((bot) => bot.id),
  ];
}

const THREAD_LINK_PATTERN = /t3-thread:\/\/v1\/([^/\s)>\]?#]+)\/([^/\s)>\]?#]+)/g;
const THREAD_LINK_HREF_PATTERN = new RegExp(`^${THREAD_LINK_PATTERN.source}$`);

export function parseThreadLink(href: string, rewrittenOrigin?: string) {
  if (rewrittenOrigin && !href.startsWith("t3-thread://")) {
    try {
      const url = new URL(href);
      if (url.origin !== rewrittenOrigin || url.search || url.hash) return null;
      href = `t3-thread://v1${url.pathname}`;
    } catch {
      return null;
    }
  }
  const match = THREAD_LINK_HREF_PATTERN.exec(href);
  if (!match) return null;
  try {
    const environmentId = decodeURIComponent(match[1]!);
    const threadId = decodeURIComponent(match[2]!);
    if (!environmentId || !threadId || /[/\s]/.test(environmentId)) return null;
    if (threadId.includes("/")) return null;
    return { environmentId: EnvironmentId.make(environmentId), threadId: ThreadId.make(threadId) };
  } catch {
    return null;
  }
}

export function rewriteThreadLinks(text: string, origin: string): string {
  return text.replace(THREAD_LINK_PATTERN, (href) => {
    const target = parseThreadLink(href);
    return target
      ? [
          origin,
          encodeURIComponent(target.environmentId),
          encodeURIComponent(target.threadId),
        ].join("/")
      : href;
  });
}

export function botVisitWatermark(
  threadUpdatedAt: string | null,
  lastReplyAt: string | undefined,
): string | null {
  if (threadUpdatedAt === null || lastReplyAt === undefined) return threadUpdatedAt;
  return Date.parse(lastReplyAt) > Date.parse(threadUpdatedAt) ? lastReplyAt : threadUpdatedAt;
}

const BOT_MORNING_MEMORY_LIMIT = 12;
export const BotMorningMemory = Schema.Struct({
  dismissed: Schema.Array(Schema.String),
  answered: Schema.Record(Schema.String, BotFindingDecision),
});
export type BotMorningMemory = typeof BotMorningMemory.Type;
export const EMPTY_BOT_MORNING_MEMORY: BotMorningMemory = { dismissed: [], answered: {} };

export function dismissBotMorning(memory: BotMorningMemory, key: string): BotMorningMemory {
  return {
    ...memory,
    dismissed: [...memory.dismissed.filter((entry) => entry !== key), key].slice(
      -BOT_MORNING_MEMORY_LIMIT,
    ),
  };
}

export function answerBotMorningFinding(
  memory: BotMorningMemory,
  key: string,
  decision: BotFindingDecision | null,
): BotMorningMemory {
  const { [key]: _, ...rest } = memory.answered;
  return {
    ...memory,
    answered: Object.fromEntries(
      Object.entries(decision === null ? rest : { ...rest, [key]: decision }).slice(
        -BOT_MORNING_MEMORY_LIMIT,
      ),
    ),
  };
}

export function botMorningLine(
  bot: Pick<BotMorning["bots"][number], "replyCount" | "latestReply">,
) {
  return bot.replyCount > 1 ? `${bot.replyCount} replies · ${bot.latestReply}` : bot.latestReply;
}

export const BOT_ROUTE_DEBOUNCE_MS = 600;

export function botRouteText(text: string): string | null {
  const trimmed = text.trim();
  return trimmed.length >= 8 && trimmed.split(/\s+/).length >= 2 ? trimmed : null;
}

export function botRouteEnvironment(
  bots: ReadonlyArray<{ readonly environmentId: EnvironmentId }>,
): EnvironmentId | null {
  const environmentIds = new Set(bots.map((entry) => entry.environmentId));
  return environmentIds.size === 1 ? bots[0]!.environmentId : null;
}

type BotRouteEntry = {
  readonly environmentId: EnvironmentId;
  readonly bot: Pick<
    BotSummary,
    "id" | "homeThreadId" | "homeThreadArchived" | "homeThreadMissing"
  >;
};

export function botRouteKey(entry: BotRouteEntry): string {
  return JSON.stringify([entry.environmentId, entry.bot.id, entry.bot.homeThreadId]);
}

export const EMPTY_BOT_MESSAGE: {
  readonly text: string;
  readonly picked: string | null;
  readonly sending: boolean;
} = { text: "", picked: null, sending: false };

const botDrafts = Atom.family((_key: string) =>
  Atom.make(EMPTY_BOT_MESSAGE).pipe(Atom.setIdleTTL(15 * 60_000)),
);

export function botMessageDraft(bots: readonly BotRouteEntry[]) {
  return botDrafts(JSON.stringify(bots.map(botRouteKey).sort()));
}

export function botRouteRequest(
  bots: ReadonlyArray<BotRouteEntry>,
  picked: string | null,
  text: string,
  debouncedText: string,
) {
  if (picked !== null || bots.length < 2 || text.trim() !== debouncedText.trim()) return null;
  const environmentId = botRouteEnvironment(bots);
  const message = botRouteText(text);
  return environmentId && message ? { environmentId, input: { text: message } } : null;
}

export function botMessageRecipient<T extends BotRouteEntry>(
  bots: ReadonlyArray<T>,
  picked: string | null,
  request: ReturnType<typeof botRouteRequest>,
  suggestion: { readonly botId: string | null } | null,
): T | null {
  const chosen =
    picked !== null
      ? bots.find((entry) => botRouteKey(entry) === picked)
      : bots.length === 1
        ? bots[0]
        : bots.find(
            (entry) =>
              entry.environmentId === request?.environmentId && entry.bot.id === suggestion?.botId,
          );
  return chosen && !chosen.bot.homeThreadMissing && !chosen.bot.homeThreadArchived ? chosen : null;
}

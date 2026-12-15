import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import {
  botThreadShellStatus,
  mainViewThreadRef,
  type MainViewBotEntry,
  type MainViewEntry,
} from "@t3tools/client-runtime/state/bot-conversation";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import {
  AuthOrchestrationOperateScope,
  type BotSummary,
  type ScopedThreadRef,
  type OpenItem,
} from "@t3tools/contracts";
import { Link, useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import {
  CheckCheckIcon,
  CheckIcon,
  ChevronRightIcon,
  MessagesSquareIcon,
  PenLineIcon,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";

import { useNowMinute } from "~/hooks/useNowMinute";
import { cn } from "~/lib/utils";
import { useProject } from "~/state/entities";
import { useEnvironments } from "~/state/environments";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";
import { formatRelativeTimeLabel } from "~/timestampFormat";
import { OpenItemRows } from "../chat/OpenItemsPanel";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Tooltip, TooltipTrigger, TooltipPopup } from "../ui/tooltip";
import { BotAvatar } from "./BotAvatar";
import { BotRouteComposer } from "./BotRouteComposer";
import { BotsMorningCards } from "./BotsMorningCard";
import { pinnedThreadDestination, type InboxView } from "./botNavigation";
import { useBotsInbox } from "./useEnvironmentBots";

const PAGE_SIZE = 20;

export function BotsInbox({
  view,
  botState,
}: {
  readonly view: InboxView | undefined;
  readonly botState: ReactNode;
}) {
  const gt = useGT();
  const inbox = useBotsInbox();
  const viewport = useRef<HTMLDivElement>(null);
  const [composing, setComposing] = useState(false);
  const { environments } = useEnvironments();
  const environmentLabels = new Map(
    environments.map(({ environmentId, label }) => [environmentId, label]),
  );
  const bots = inbox.activity.filter((entry) => entry.kind === "bot");
  const { "needs-you": needsYou, updates, working, resolved } = inbox;
  const current =
    view ??
    (needsYou.length
      ? "needs-you"
      : updates.length
        ? "updates"
        : working.length
          ? "working"
          : "needs-you");
  const tabs = [
    {
      id: "needs-you",
      label: gt`Needs you`,
      count: needsYou.length,
      empty: gt`Nothing needs your attention.`,
    },
    { id: "updates", label: gt`Updates`, count: updates.length, empty: gt`You’re up to date.` },
    { id: "working", label: gt`Working`, count: working.length, empty: gt`No work in progress.` },
    {
      id: "resolved",
      label: gt`Resolved`,
      count: resolved.length,
      empty: gt`No items resolved in the last 24 hours.`,
    },
  ] as const;
  const [expanded, setExpanded] = useState<{ view: InboxView; limit: number } | null>(null);
  const limit = expanded?.view === current ? expanded.limit : PAGE_SIZE;
  const rows = inbox[current];
  const active = tabs.find((tab) => tab.id === current);
  const labels = environmentLabels.size > 1 ? environmentLabels : null;
  return (
    <div
      ref={viewport}
      className="@container scrollbar-gutter-both min-h-0 flex-1 scroll-pt-24 overflow-y-auto overscroll-contain"
    >
      <div className="mx-auto grid max-w-5xl items-start gap-x-10 gap-y-4 px-4 py-4 @lg:gap-y-6 @lg:px-8 @lg:py-7 @4xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-4 @max-4xl:contents">
          <div className="flex min-w-0 items-center justify-between gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              <T>Inbox</T>
            </h1>
            {bots.length > 0 ? (
              <div className="@4xl:hidden">
                <Button
                  variant={composing ? "secondary" : "outline"}
                  size="sm"
                  aria-controls="inbox-message"
                  aria-expanded={composing}
                  onClick={() => setComposing(!composing)}
                >
                  <PenLineIcon />
                  <span className="@max-[27rem]:sr-only">
                    <T>Message a bot</T>
                  </span>
                </Button>
              </div>
            ) : null}
          </div>
          <section className="flex min-w-0 flex-col gap-4 @max-4xl:order-2">
            <div className="sticky top-0 z-10 bg-background @max-[27rem]:py-1">
              <nav
                aria-label={gt`Inbox`}
                className="grid min-w-0 grid-cols-2 gap-1 @max-[27rem]:rounded-xl @max-[27rem]:bg-muted/60 @max-[27rem]:p-1 @[27rem]:flex @[27rem]:gap-x-3 @[27rem]:overflow-x-auto @[27rem]:border-b @[27rem]:border-border/70 @lg:gap-x-5"
              >
                {tabs.map(({ id, label, count }) => (
                  <Link
                    key={id}
                    to="/bots"
                    search={{ view: id }}
                    onClick={() => viewport.current?.scrollTo({ top: 0 })}
                    replace
                    aria-current={current === id ? "page" : undefined}
                    className={cn(
                      "flex min-h-10 shrink-0 items-center gap-1 text-xs font-medium outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @max-[27rem]:justify-center @max-[27rem]:rounded-lg @[27rem]:border-b-2 @lg:gap-1.5 @lg:text-sm",
                      current === id
                        ? "border-primary text-foreground @max-[27rem]:bg-primary/10 @max-[27rem]:text-primary"
                        : "border-transparent text-muted-foreground",
                    )}
                  >
                    {label}
                    {count > 0 ? (
                      <Badge size="sm" variant={id === "needs-you" ? "default" : "secondary"}>
                        {count}
                      </Badge>
                    ) : null}
                  </Link>
                ))}
              </nav>
            </div>
            {current === "resolved" && resolved.length ? (
              <p className="text-xs text-muted-foreground">
                <T>Last 24 hours</T>
              </p>
            ) : null}
            <div
              className={cn(
                "flex min-w-0 flex-col",
                current === "needs-you" ? "gap-6" : "divide-y divide-border/60",
              )}
            >
              {rows.slice(0, limit).map((entry) => {
                const shell = entry.kind === "bot" ? entry.shell : entry.thread;
                const threadRef = mainViewThreadRef(entry);
                return (
                  <InboxConversation
                    key={threadKey(threadRef)}
                    threadRef={threadRef}
                    shell={shell}
                    bot={entry.kind === "bot" ? entry.bot : undefined}
                    environmentLabel={labels?.get(threadRef.environmentId)}
                    items={entry.items}
                    time={current === "working" ? shell?.latestRun?.startedAt : entry.activityAt}
                    view={current}
                    attention={entry.attention}
                  />
                );
              })}
              {active?.count === 0 ? (
                <div
                  role="status"
                  className="flex flex-col items-center gap-3 py-14 text-sm text-muted-foreground"
                >
                  <CheckCheckIcon aria-hidden className="size-6 text-icon-muted" />
                  {active.empty}
                </div>
              ) : null}
            </div>
            {(active?.count ?? 0) > limit ? (
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setExpanded({ view: current, limit: limit + PAGE_SIZE })}
                >
                  <T>Show more</T>
                </Button>
              </div>
            ) : null}
            {bots.length > 0 ? <BotsMorningCards /> : null}
          </section>
        </div>
        {bots.length > 0 ? (
          <aside className="flex min-w-0 flex-col gap-6 @max-4xl:contents @4xl:sticky @4xl:top-7">
            <section
              id="inbox-message"
              className={cn(
                "flex min-w-0 flex-col gap-3 @max-4xl:order-1",
                !composing && "@max-4xl:hidden",
              )}
            >
              <h2 className="text-sm font-semibold @max-4xl:hidden">
                <T>Message a bot</T>
              </h2>
              <BotRouteComposer />
            </section>
            <section className="min-w-0 @max-4xl:order-3">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <T>Bots</T>
                <span className="font-normal text-muted-foreground">{bots.length}</span>
              </h2>
              <ul className="-mx-2 flex flex-col">
                {bots.map((entry) => (
                  <BotShortcut
                    key={`${entry.environmentId}:${entry.bot.id}`}
                    entry={entry}
                    environmentLabel={labels?.get(entry.environmentId)}
                  />
                ))}
              </ul>
            </section>
          </aside>
        ) : (
          <div className="@max-4xl:order-3">{botState}</div>
        )}
      </div>
    </div>
  );
}

function InboxConversation({
  threadRef,
  shell,
  bot,
  items,
  time,
  view,
  attention,
  environmentLabel,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly shell: EnvironmentThreadShell | undefined;
  readonly bot: BotSummary | undefined;
  readonly items: readonly OpenItem[];
  readonly time: string | null | undefined;
  readonly view: InboxView;
  readonly attention?: MainViewEntry["attention"];
  readonly environmentLabel: string | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const now = useNowMinute();
  const navigate = useNavigate();
  const project = useProject(shell ? scopeProjectRef(shell.environmentId, shell.projectId) : null);
  const title = bot?.name ?? shell?.title ?? gt`Thread`;
  const metadata = [
    project?.isScratch ? null : project?.title,
    shell?.group?.name,
    environmentLabel,
  ]
    .filter(Boolean)
    .join(" · ");
  const failed = view === "updates" && attention === "failed";
  const request = shell?.hasPendingApprovals
    ? gt`Needs approval`
    : shell?.hasPendingUserInput
      ? gt`Needs input`
      : shell?.pendingGuestMessageCount
        ? gt`Guest request`
        : null;
  const preview =
    view === "updates"
      ? failed
        ? shell?.source.lastError
        : (bot?.lastReply?.text ?? shell?.source.latestVisibleMessage?.text)
      : null;
  const open = () => {
    if (bot) void navigate({ to: "/bots", search: { env: threadRef.environmentId, bot: bot.id } });
    else void navigate(pinnedThreadDestination(threadRef));
  };
  return (
    <section className={cn("flex min-w-0 flex-col gap-2", view !== "needs-you" && "py-2")}>
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={open}
          className="group -mx-2 flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-start hover:bg-accent/60 focus-visible:outline-ring"
        >
          {bot ? (
            <BotAvatar name={bot.name} size="md" />
          ) : (
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <MessagesSquareIcon className="size-4" />
            </span>
          )}
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span dir="auto" className="truncate text-sm font-medium">
              {title}
            </span>
            {metadata ? (
              <span className="truncate text-xs text-muted-foreground">{metadata}</span>
            ) : null}
            {preview ? (
              <span
                dir="auto"
                className="mt-1 line-clamp-2 text-sm wrap-anywhere text-muted-foreground"
              >
                {preview}
              </span>
            ) : null}
          </span>
          {failed ? (
            <Badge variant="error">{gt`Failed`}</Badge>
          ) : view === "needs-you" && request ? (
            <Badge variant="warning">{request}</Badge>
          ) : time && view !== "needs-you" ? (
            <time dateTime={time} className="shrink-0 text-xs text-muted-foreground">
              {formatRelativeTimeLabel(time, Date.parse(`${now}:00.000Z`), m)}
            </time>
          ) : null}
          <ChevronRightIcon
            aria-hidden
            className="size-4 shrink-0 text-icon-muted group-hover:text-foreground"
          />
        </button>
        {view === "updates" && time ? (
          <MarkRead threadRef={threadRef} time={time} title={title} />
        ) : null}
      </div>
      {items.length > 0 ? (
        <OpenItemRows threadRef={threadRef} items={items} cwd={shell?.worktreePath} />
      ) : null}
    </section>
  );
}

function MarkRead({
  threadRef,
  time,
  title,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly time: string;
  readonly title: string;
}) {
  const gt = useGT();
  const canOperate = useEnvironmentScope(threadRef.environmentId, AuthOrchestrationOperateScope);
  const visit = useOrchestrationCommand(threadEnvironment.visit);
  const [pending, setPending] = useState(false);
  if (!canOperate) return null;
  const markRead = async () => {
    setPending(true);
    try {
      await visit({
        environmentId: threadRef.environmentId,
        input: { threadId: threadRef.threadId, visitedAt: time },
      });
    } finally {
      setPending(false);
    }
  };
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-sm"
            variant="ghost-muted"
            aria-label={gt`Mark ${{ title }} as read`}
            disabled={pending}
            onClick={() => void markRead()}
          />
        }
      >
        <CheckIcon />
      </TooltipTrigger>
      <TooltipPopup>
        <T>Mark as read</T>
      </TooltipPopup>
    </Tooltip>
  );
}

function BotShortcut({
  entry,
  environmentLabel,
}: {
  readonly entry: MainViewBotEntry;
  readonly environmentLabel: string | undefined;
}) {
  const gt = useGT();
  const { bot, shell, environmentId, working, attention } = entry;
  const status = botThreadShellStatus(shell, bot);
  const detail =
    status === "missing"
      ? gt`Home thread missing`
      : status === "archived"
        ? gt`Archived`
        : status === "queue-held"
          ? gt`Queue held`
          : attention === "needs-you"
            ? gt`Needs you`
            : attention === "failed"
              ? gt`Failed`
              : bot.paused
                ? gt`Paused`
                : working
                  ? gt`Working`
                  : null;
  return (
    <li>
      <Link
        to="/bots"
        search={{ env: environmentId, bot: bot.id }}
        className="flex min-h-10 items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-accent/60 focus-visible:outline-ring"
      >
        <BotAvatar name={bot.name} size="md" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span dir="auto" className="truncate text-sm font-medium">
            {bot.name}
          </span>
          {environmentLabel ? (
            <span className="truncate text-xs text-muted-foreground">{environmentLabel}</span>
          ) : null}
        </span>
        {detail ? <span className="shrink-0 text-xs text-muted-foreground">{detail}</span> : null}
        {attention ? (
          <span
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              attention === "failed" ? "bg-destructive" : "bg-primary",
            )}
          />
        ) : null}
      </Link>
    </li>
  );
}

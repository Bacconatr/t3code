import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { conversationThreadHistory } from "@t3tools/client-runtime/state/thread-history-merge";
import { createBotChatProjector } from "@t3tools/client-runtime/state/bot-chat-rows";
import {
  botChatHistoryStart,
  botNeedsYou,
  botThreadShellStatus,
  botWorkingLabel,
  shouldLoadEarlierBotChatHistory,
} from "@t3tools/client-runtime/state/bot-conversation";
import type { BotSummary, EnvironmentId } from "@t3tools/contracts";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import { isElectron } from "../../env";
import { useThreadHistory, useThreadProjection, useThreadShell } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import ChatView from "../ChatView";
import { Button } from "../ui/button";
import {
  WorkspaceBreadcrumb,
  WorkspaceBreadcrumbItem,
  WorkspaceBreadcrumbSeparator,
  WorkspaceBreadcrumbText,
} from "../WorkspaceBreadcrumb";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { BotAvatar, totMood, type TotMood } from "./BotAvatar";
import { BotBrowserButton } from "./BotBrowserButton";
import { BotsState } from "./BotsState";
import { createBotTimelineFilter } from "./botTimeline";
import { TotDecisions } from "./TotDecisions";
import { useBotPreviewShortcuts } from "./useBotPreviewShortcuts";

export function BotsBreadcrumb(props: { readonly botName: string | null }) {
  return (
    <WorkspaceBreadcrumb ariaLabel="Tots breadcrumb" className="min-w-0 flex-1">
      <WorkspaceBreadcrumbItem current={props.botName === null}>
        <h1>Tots</h1>
      </WorkspaceBreadcrumbItem>
      {props.botName !== null ? (
        <>
          <WorkspaceBreadcrumbSeparator />
          <WorkspaceBreadcrumbItem current>
            <WorkspaceBreadcrumbText title={props.botName}>{props.botName}</WorkspaceBreadcrumbText>
          </WorkspaceBreadcrumbItem>
        </>
      ) : null}
    </WorkspaceBreadcrumb>
  );
}

export function BotChat(props: {
  readonly bot: BotSummary;
  readonly environmentId: EnvironmentId;
  readonly onOpenInfo: () => void;
  readonly onRunSettled: () => void;
}) {
  const { bot, environmentId, onOpenInfo, onRunSettled } = props;
  const threadId = bot.homeThreadId;
  const threadRef = useMemo(
    () => scopeThreadRef(environmentId, threadId),
    [environmentId, threadId],
  );
  const shell = useThreadShell(threadRef);
  useBotPreviewShortcuts(threadRef);
  const projection = useThreadProjection(threadRef)?.projection ?? null;
  const history = conversationThreadHistory(useThreadHistory(threadRef));
  const detail = useEnvironmentQuery(
    serverEnvironment.bots.get({ environmentId, input: { botId: bot.id } }),
  );
  const projectChat = useMemo(() => createBotChatProjector(), []);
  const items = useMemo(() => {
    const messages = projection?.messages ?? [];
    return projectChat({
      bot,
      detail: detail.data,
      since: botChatHistoryStart(messages, history.hasMoreHistory),
      messages,
      runs: projection?.runs ?? [],
      turnItems: projection?.turnItems ?? [],
      visibleTurnItems: projection?.visibleTurnItems ?? [],
    });
  }, [projectChat, bot, detail.data, history.hasMoreHistory, projection]);
  const workingLabel = useMemo(() => botWorkingLabel(projection), [projection]);

  const visitThread = useAtomCommand(threadEnvironment.visit, { reportFailure: false });
  const visitedReplyAt = useRef<string | null>(null);
  const lastReplyAt = bot.lastReply?.at;
  const lastVisitedAt = shell?.lastVisitedAt;
  useEffect(() => {
    if (lastReplyAt === undefined || lastVisitedAt === undefined) return;
    if (visitedReplyAt.current === lastReplyAt) return;
    if (lastVisitedAt !== null && Date.parse(lastVisitedAt) >= Date.parse(lastReplyAt)) return;
    visitedReplyAt.current = lastReplyAt;
    void visitThread({ environmentId, input: { threadId, visitedAt: lastReplyAt } });
  }, [environmentId, lastReplyAt, lastVisitedAt, threadId, visitThread]);

  const loadEarlierHistory = useAtomCommand(threadEnvironment.loadEarlierHistory, {
    reportFailure: false,
  });
  const autoHistory = useRef<string | null>(null);
  const hasOwnerMessage = items.some((item) => item.kind === "you");
  useEffect(() => {
    if (projection === null) return;
    if (autoHistory.current === history.historyCursor) return;
    if (!shouldLoadEarlierBotChatHistory({ hasOwnerMessage, history })) return;
    autoHistory.current = history.historyCursor;
    void loadEarlierHistory({ environmentId, input: { threadId, conversationOnly: true } });
  }, [environmentId, hasOwnerMessage, history, loadEarlierHistory, projection, threadId]);

  const working = workingLabel !== null;
  const settle = useEffectEvent(() => {
    onRunSettled();
    detail.refresh();
  });
  useEffect(() => {
    if (!working) settle();
  }, [working]);

  const archived = shell?.archivedAt != null;
  const mood = totMood({
    status: botThreadShellStatus(shell, bot),
    needsYou: shell !== null && botNeedsYou(shell),
    paused: bot.paused,
  });
  const header = useMemo(
    () => (
      <BotHeader
        bot={bot}
        environmentId={environmentId}
        archived={archived}
        mood={mood}
        onOpenInfo={onOpenInfo}
        onUnarchived={onRunSettled}
      />
    ),
    [archived, bot, environmentId, mood, onOpenInfo, onRunSettled],
  );
  const timelineEntries = useMemo(() => createBotTimelineFilter(items), [items]);
  const presentation = useMemo(
    () => ({
      header,
      footer: <TotDecisions threadRef={threadRef} />,
      composerPlaceholder: `Message ${bot.name}`,
      hidesProjectControls: true,
      workingLabel,
      timelineEntries,
      queuedRunIds: new Set(
        items.flatMap((item) => (item.kind === "you" && item.runId !== null ? [item.runId] : [])),
      ),
    }),
    [bot.name, header, threadRef, timelineEntries, workingLabel, items],
  );

  if (shell === null) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <WorkspacePageHeader electron={isElectron}>{header}</WorkspacePageHeader>
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <BotsState
            title={bot.homeThreadMissing ? "This tot's home thread is missing" : "Loading…"}
          />
        </div>
      </div>
    );
  }
  return (
    <div data-tot-chat className="contents">
      <ChatView
        environmentId={environmentId}
        threadId={threadId}
        routeKind="server"
        presentation={presentation}
      />
    </div>
  );
}

const MOOD_LABELS = {
  working: "Working",
  "needs-you": "Needs you",
  failed: "Hit a problem",
  paused: "Paused",
} as const;

function BotHeader(props: {
  readonly bot: BotSummary;
  readonly environmentId: EnvironmentId;
  readonly archived: boolean;
  readonly mood: TotMood;
  readonly onOpenInfo: () => void;
  readonly onUnarchived: () => void;
}) {
  const unarchiveThread = useAtomCommand(threadEnvironment.unarchive);
  const [unarchiving, setUnarchiving] = useState(false);
  const unarchive = async () => {
    setUnarchiving(true);
    try {
      await unarchiveThread({
        environmentId: props.environmentId,
        input: { threadId: props.bot.homeThreadId },
      });
      props.onUnarchived();
    } finally {
      setUnarchiving(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 pr-24">
      <button
        type="button"
        aria-label={`About ${props.bot.name}`}
        className="flex min-w-0 items-center gap-2 rounded-full bg-accent/60 py-1 pr-4 pl-2 hover:bg-accent"
        onClick={props.onOpenInfo}
      >
        <BotAvatar name={props.bot.name} size="sm" mood={props.mood} />
        <h1 className="min-w-0 truncate font-medium text-sm">{props.bot.name}</h1>
        {props.mood === "idle" ? null : (
          <span className="shrink-0 text-muted-foreground text-xs">{MOOD_LABELS[props.mood]}</span>
        )}
      </button>
      {props.archived ? (
        <Button size="sm" variant="outline" disabled={unarchiving} onClick={() => void unarchive()}>
          {unarchiving ? "Unarchiving…" : "Unarchive"}
        </Button>
      ) : null}
      <BotBrowserButton environmentId={props.environmentId} threadId={props.bot.homeThreadId} />
    </div>
  );
}

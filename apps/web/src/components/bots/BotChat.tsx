import { useAtomMount } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { conversationThreadHistory } from "@t3tools/client-runtime/state/thread-history-merge";
import {
  createBotChatProjector,
  createBotChatHistoryLoader,
} from "@t3tools/client-runtime/state/bot-chat-rows";
import {
  botChatHistoryStart,
  botWorkingLabel,
} from "@t3tools/client-runtime/state/bot-conversation";
import {
  AuthOrchestrationOperateScope,
  type BotSummary,
  type EnvironmentId,
} from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { InfoIcon } from "lucide-react";
import { useState } from "react";

import { isElectron } from "../../env";
import { useThreadHistory, useThreadProjection, useQuietThreadShell } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentScope } from "../../state/session";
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
import { BotBrowserButton } from "./BotBrowserButton";
import { BotsState } from "./BotsState";
import { createBotTimelineFilter } from "./botTimeline";
import { useBotPreviewShortcuts } from "./useBotPreviewShortcuts";

export function BotsBreadcrumb(props: { readonly botName: string | null }) {
  const gt = useGT();
  return (
    <WorkspaceBreadcrumb ariaLabel={gt`Bots`} className="min-w-0 flex-1">
      <WorkspaceBreadcrumbItem current={props.botName === null}>
        {props.botName === null ? (
          gt`Bots`
        ) : (
          <Link
            to="/bots"
            search={{}}
            className="rounded-sm hover:text-foreground focus-visible:outline-ring"
          >{gt`Inbox`}</Link>
        )}
      </WorkspaceBreadcrumbItem>
      {props.botName !== null ? (
        <>
          <WorkspaceBreadcrumbSeparator />
          <WorkspaceBreadcrumbItem current>
            <WorkspaceBreadcrumbText>{props.botName}</WorkspaceBreadcrumbText>
          </WorkspaceBreadcrumbItem>
        </>
      ) : null}
    </WorkspaceBreadcrumb>
  );
}

const botHistory = createBotChatHistoryLoader(threadEnvironment.loadEarlierHistory);

export function BotChat(props: {
  readonly bot: BotSummary;
  readonly environmentId: EnvironmentId;
  readonly onOpenInfo: () => void;
}) {
  const gt = useGT();
  const { bot, environmentId, onOpenInfo } = props;
  const threadId = bot.homeThreadId;
  const threadRef = scopeThreadRef(environmentId, threadId);
  const shell = useQuietThreadShell(threadRef);
  const resolve = useMessages();
  useBotPreviewShortcuts(threadRef);
  const projection = useThreadProjection(threadRef)?.projection ?? null;
  const history = conversationThreadHistory(useThreadHistory(threadRef));
  const detail = useEnvironmentQuery(
    serverEnvironment.bots.get({ environmentId, input: { botId: bot.id } }),
  );
  const [projectChat] = useState(createBotChatProjector);
  const messages = projection?.messages ?? [];
  const items = projectChat({
    bot,
    detail: detail.data,
    since: botChatHistoryStart(messages, history.hasMoreHistory),
    messages,
    runs: projection?.runs ?? [],
    turnItems: projection?.turnItems ?? [],
    visibleTurnItems: projection?.visibleTurnItems ?? [],
  });

  useAtomMount(botHistory(projection ? threadRef : null, history, items));

  const archived = shell?.archivedAt != null || bot.homeThreadArchived === true;
  const header = (
    <BotHeader
      bot={bot}
      environmentId={environmentId}
      archived={archived}
      onOpenInfo={onOpenInfo}
    />
  );
  const presentation = {
    header,
    workingLabel: botWorkingLabel(projection, resolve),
    timelineEntries: createBotTimelineFilter(items),
    queuedRunIds: new Set(
      items.flatMap((item) => (item.kind === "you" && item.runId !== null ? [item.runId] : [])),
    ),
  };

  if (shell === null) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <WorkspacePageHeader electron={isElectron}>{header}</WorkspacePageHeader>
        <div className="flex min-h-0 flex-1 items-center justify-center">
          <BotsState
            title={
              bot.homeThreadMissing
                ? gt`Home thread missing`
                : archived
                  ? gt`This bot’s home thread is archived.`
                  : gt`Loading…`
            }
          />
        </div>
      </div>
    );
  }
  return (
    <ChatView
      environmentId={environmentId}
      threadId={threadId}
      routeKind="server"
      presentation={presentation}
    />
  );
}

function BotHeader(props: {
  readonly bot: BotSummary;
  readonly environmentId: EnvironmentId;
  readonly archived: boolean;
  readonly onOpenInfo: () => void;
}) {
  const gt = useGT();
  const canOperate = useEnvironmentScope(props.environmentId, AuthOrchestrationOperateScope);
  const unarchiveThread = useAtomCommand(threadEnvironment.unarchive);
  const [unarchiving, setUnarchiving] = useState(false);
  const unarchive = async () => {
    setUnarchiving(true);
    try {
      await unarchiveThread({
        environmentId: props.environmentId,
        input: { threadId: props.bot.homeThreadId },
      });
    } finally {
      setUnarchiving(false);
    }
  };
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 pr-24">
      <BotsBreadcrumb botName={props.bot.name} />
      {props.archived ? (
        <Button
          size="sm"
          variant="outline"
          disabled={!canOperate || unarchiving}
          onClick={() => void unarchive()}
        >
          {unarchiving ? gt`Unarchiving…` : gt`Unarchive`}
        </Button>
      ) : null}
      <BotBrowserButton environmentId={props.environmentId} threadId={props.bot.homeThreadId} />
      <Button
        aria-label={gt`About ${{ name: props.bot.name }}`}
        size="icon-sm"
        variant="ghost"
        onClick={props.onOpenInfo}
      >
        <InfoIcon />
      </Button>
    </div>
  );
}

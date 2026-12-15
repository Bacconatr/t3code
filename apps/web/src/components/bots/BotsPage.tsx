import { Navigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { useState } from "react";

import { useLiveRefresh } from "../../hooks/useLiveRefresh";
import { isElectron } from "../../env";
import { useEnvironments } from "../../state/environments";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { resolveBotSelection, type InboxView } from "./botNavigation";
import { refreshEnvironmentBots } from "./useEnvironmentBots";
import { useBotsData } from "./BotsDataProvider";
import { BotsState } from "./BotsState";
import { BotChat, BotsBreadcrumb } from "./BotChat";
import { BotInfoSheet } from "./BotInfoSheet";
import { BotsInbox } from "./BotsInbox";

export function BotsPage({
  botId,
  view,
  environmentId: requestedEnvironmentId,
}: {
  readonly view: InboxView | undefined;
  readonly botId: string | undefined;
  readonly environmentId: string | undefined;
}) {
  const gt = useGT();
  const { environments, isReady } = useEnvironments();
  const { bots, queries } = useBotsData();
  useLiveRefresh(refreshEnvironmentBots, { intervalMs: null, refreshOnShow: true });
  const [infoOpen, setInfoOpen] = useState(false);

  const selection = resolveBotSelection(bots, { bot: botId, env: requestedEnvironmentId });
  const disconnected = environments.filter(
    (environment) => environment.connection.phase !== "connected",
  );
  const relevantQueries = requestedEnvironmentId
    ? queries.filter((query) => query.environmentId === requestedEnvironmentId)
    : queries;
  const failedQuery = relevantQueries.find((query) => query.error !== null);
  const loading = !isReady || relevantQueries.some((query) => query.isLoading);
  const unavailable =
    isReady &&
    (requestedEnvironmentId
      ? !queries.some((query) => query.environmentId === requestedEnvironmentId) ||
        (disconnected.some((environment) => environment.environmentId === requestedEnvironmentId) &&
          relevantQueries.every((query) => query.data === null))
      : queries.length === 0 || (bots.length === 0 && disconnected.length > 0));
  const pageState = unavailable ? (
    <BotsState
      title={gt`Environment disconnected`}
      description={gt`Connect to the environment to see its bots.`}
    />
  ) : loading ? (
    <BotsState title={gt`Loading bots…`} />
  ) : failedQuery ? (
    <BotsState
      title={gt`Could not load bots`}
      description={failedQuery.error ?? undefined}
      retry={failedQuery.refresh}
    />
  ) : !relevantQueries.some((query) => query.supported) ? (
    <BotsState
      title={gt`Bots aren't available`}
      description={gt`This environment's server doesn't support bots.`}
    />
  ) : botId ? (
    <BotsState title={gt`Bot not found`} description={gt`This bot may have been removed.`} />
  ) : (
    <BotsState
      title={gt`No bots yet`}
      description={gt`Add a bot folder to the bots directory in your T3 home.`}
    />
  );
  if (selection && requestedEnvironmentId === undefined) {
    return (
      <Navigate
        to="/bots"
        search={{ env: selection.environmentId, bot: selection.bot.id }}
        replace
      />
    );
  }

  return (
    <SidebarInset className="isolate h-dvh min-h-0 overflow-hidden overscroll-y-none">
      {selection ? (
        <BotChat
          key={`${selection.environmentId}:${selection.bot.id}`}
          bot={selection.bot}
          environmentId={selection.environmentId}
          onOpenInfo={() => setInfoOpen(true)}
        />
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground">
          <WorkspacePageHeader electron={isElectron}>
            <BotsBreadcrumb botName={null} />
          </WorkspacePageHeader>
          {botId ? (
            <div className="flex min-h-0 flex-1 items-center justify-center">{pageState}</div>
          ) : (
            <BotsInbox view={view} botState={bots.length === 0 ? pageState : null} />
          )}
        </div>
      )}

      {selection ? (
        <BotInfoSheet
          bot={selection.bot}
          environmentId={selection.environmentId}
          open={infoOpen}
          onOpenChange={setInfoOpen}
          onPausedChange={selection.refresh}
        />
      ) : null}
    </SidebarInset>
  );
}

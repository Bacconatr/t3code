import { mainViewEntries } from "@t3tools/client-runtime/state/bot-conversation";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";

import { isElectron } from "../../env";
import { useVisibleThreadShells } from "../../state/entities";
import { useEnvironments } from "../../state/environments";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { resolveBotSelection } from "./botNavigation";
import { refreshEnvironmentBots } from "./useEnvironmentBots";
import { useBotsData } from "./BotsDataProvider";
import { BotListItem } from "./BotsSidebar";
import { BotsState } from "./BotsState";
import { BotChat, BotsBreadcrumb } from "./BotChat";
import { BotInfoSheet } from "./BotInfoSheet";
import { BotsMorningCards } from "./BotsMorningCard";
import { BotRouteComposer } from "./BotRouteComposer";

export function BotsPage({
  botId,
  environmentId: requestedEnvironmentId,
}: {
  readonly botId: string | undefined;
  readonly environmentId: string | undefined;
}) {
  const { environments, isReady } = useEnvironments();
  const { bots, queries } = useBotsData();
  useEffect(() => {
    refreshEnvironmentBots();
    window.addEventListener("focus", refreshEnvironmentBots);
    return () => window.removeEventListener("focus", refreshEnvironmentBots);
  }, []);
  const navigate = useNavigate();
  const [infoOpen, setInfoOpen] = useState(false);
  const openInfo = useCallback(() => setInfoOpen(true), []);
  const selection = resolveBotSelection(bots, { bot: botId, env: requestedEnvironmentId });
  const selected = selection?.bot ?? null;
  const environmentId = selection?.environmentId;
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
      title="Environment disconnected"
      description="Connect to the environment to see its tots."
    />
  ) : loading ? (
    <BotsState title="Loading tots…" />
  ) : failedQuery ? (
    <BotsState
      title="Could not load tots"
      description={failedQuery.error!}
      retry={failedQuery.refresh}
    />
  ) : !relevantQueries.some((query) => query.supported) ? (
    <BotsState
      title="Tots aren't available"
      description="This environment's server doesn't support tots."
    />
  ) : botId ? (
    <BotsState title="Tot not found" description="This tot may have been removed." />
  ) : (
    <BotsState
      title="No tots yet"
      description="Add a folder for it to the bots directory in your T3 home."
    />
  );
  useEffect(() => {
    if (selection && requestedEnvironmentId === undefined) {
      void navigate({
        to: "/bots",
        search: { env: selection.environmentId, bot: selection.bot.id },
        replace: true,
      });
    }
  }, [navigate, selection, requestedEnvironmentId]);

  return (
    <SidebarInset className="isolate h-dvh min-h-0 overflow-hidden overscroll-y-none">
      {selected && environmentId ? (
        <BotChat
          key={`${environmentId}:${selected.id}`}
          bot={selected}
          environmentId={environmentId}
          onOpenInfo={openInfo}
          onRunSettled={selection!.refresh}
        />
      ) : (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background text-foreground">
          <WorkspacePageHeader electron={isElectron}>
            <BotsBreadcrumb botName={null} />
          </WorkspacePageHeader>
          <div className="flex min-h-0 min-w-0 flex-1 items-center justify-center">
            {bots.length > 0 && !botId ? (
              <div className="flex max-h-full w-full flex-col items-center gap-3 overflow-y-auto p-4">
                <TotRoster />
                <BotRouteComposer />
                <BotsMorningCards />
              </div>
            ) : (
              pageState
            )}
          </div>
        </div>
      )}

      {selected && environmentId ? (
        <BotInfoSheet
          bot={selected}
          environmentId={environmentId}
          open={infoOpen}
          onOpenChange={setInfoOpen}
          onPausedChange={selection!.refresh}
        />
      ) : null}
    </SidebarInset>
  );
}

/** Every tot on the landing page: on a phone the sidebar that lists them is closed. */
function TotRoster() {
  const { bots, queries } = useBotsData();
  const threads = useVisibleThreadShells();
  const navigate = useNavigate();
  const entries = mainViewEntries({ threads, bots }).filter((entry) => entry.kind === "bot");
  return (
    <ul className="w-full max-w-xl">
      {entries.map((entry) => (
        <BotListItem
          key={`${entry.environmentId}:${entry.bot.id}`}
          entry={entry}
          selected={false}
          environmentLabel={undefined}
          refresh={queries.find((query) => query.environmentId === entry.environmentId)?.refresh}
          onSelect={() =>
            void navigate({
              to: "/bots",
              search: { env: entry.environmentId, bot: entry.bot.id },
            })
          }
        />
      ))}
    </ul>
  );
}

import {
  botThreadShellStatus,
  mainViewEntries,
  type MainViewBotEntry,
} from "@t3tools/client-runtime/state/bot-conversation";
import { countOpenItems, groupOpenItems } from "@t3tools/client-runtime/state/open-items";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { n, part, plural, useGT, useMessages } from "gt-react";
import { ArrowLeftIcon, EllipsisIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { useNowMinute } from "../../hooks/useNowMinute";
import { cn } from "../../lib/utils";
import { startNewThreadFromContext } from "../../lib/chatThreadActions";
import { useProjects, useVisibleThreadShells } from "../../state/entities";
import { useEnvironmentScope } from "../../state/session";
import { useEnvironments } from "../../state/environments";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import Sidebar from "../Sidebar";
import { ungrouped, useSetThreadGroups } from "../ThreadGroupDialog";
import { SidebarThreadHeader } from "../sidebar/SidebarThreadHeader";
import { useNavigateToMainApp } from "../sidebar/mainAppLocation";
import type { SidebarRouteReveal } from "../sidebar/routeReveal";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SidebarGroup, useSidebar } from "../ui/sidebar";
import { BotAvatar, totMood } from "./BotAvatar";
import { useBotsData } from "./BotsDataProvider";
import { BotsState } from "./BotsState";
import { parseBotsSearch, resolveBotSelection } from "./botNavigation";

export function BotsSidebar() {
  const gt = useGT();
  const { bots, queries } = useBotsData();
  const { environments } = useEnvironments();
  const threads = useVisibleThreadShells();
  const projects = useProjects();
  const newThreadContext = useHandleNewThread();
  const navigate = useNavigate();
  const navigateToMainApp = useNavigateToMainApp();
  const { isMobile, setOpenMobile } = useSidebar();
  const search = useLocation({ select: (location) => parseBotsSearch(location.search) });
  const selected = resolveBotSelection(bots, search);
  const [query, setQuery] = useState("");
  const [routeReveal] = useState<SidebarRouteReveal>(() => ({
    observedKey: null,
    pendingKey: null,
  }));
  const searchInputRef = useRef<HTMLInputElement>(null);
  const closeMobileSidebar = () => {
    if (isMobile) setOpenMobile(false);
  };
  const allEntries = mainViewEntries({ threads, bots });
  const needsYouCount = allEntries.filter((entry) => entry.attention === "needs-you").length;
  const searchQuery = query.trim().toLocaleLowerCase();
  const entries =
    searchQuery.length === 0
      ? allEntries
      : allEntries.filter((entry) =>
          entry.kind === "bot"
            ? entry.bot.name.toLocaleLowerCase().includes(searchQuery) ||
              entry.bot.id.toLocaleLowerCase().includes(searchQuery)
            : entry.thread.title.toLocaleLowerCase().includes(searchQuery),
        );
  const refreshByEnvironment = new Map(
    queries.map((entry) => [entry.environmentId, entry.refresh]),
  );
  const labelByEnvironment = new Map(
    environments.map((entry) => [entry.environmentId, entry.label]),
  );

  return (
    <Sidebar
      routeReveal={routeReveal}
      mainView={{
        searching: searchQuery.length > 0,
        items: entries.map((entry) =>
          entry.kind === "thread"
            ? { thread: entry.thread, needsYou: entry.attention === "needs-you" }
            : {
                botRow: (
                  <BotListItem
                    key={`bot:${entry.environmentId}:${entry.bot.id}`}
                    entry={entry}
                    selected={
                      selected?.environmentId === entry.environmentId &&
                      selected.bot.id === entry.bot.id
                    }
                    environmentLabel={
                      environments.length > 1
                        ? labelByEnvironment.get(entry.environmentId)
                        : undefined
                    }
                    refresh={refreshByEnvironment.get(entry.environmentId)}
                    onSelect={() => {
                      closeMobileSidebar();
                      void navigate({
                        to: "/bots",
                        search: { env: entry.environmentId, bot: entry.bot.id },
                      });
                    }}
                  />
                ),
              },
        ),
        fixedHeader: (
          <SidebarGroup>
            <div className="mb-2 flex items-center justify-between gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  closeMobileSidebar();
                  void navigateToMainApp();
                }}
              >
                <ArrowLeftIcon />
                {gt`Threads`}
              </Button>
              <span className="min-w-0 truncate text-sm font-medium">
                {needsYouCount > 0 ? gt`Tots · ${{ count: needsYouCount }} waiting` : gt`Tots`}
              </span>
            </div>
            <SidebarThreadHeader
              hasProjects={projects.length > 0}
              projectScope={null}
              onNewThread={(event) => {
                closeMobileSidebar();
                if (event.shiftKey || projects.length <= 1) {
                  void startNewThreadFromContext({
                    activeDraftThread: newThreadContext.activeDraftThread,
                    activeThread: newThreadContext.activeThread ?? undefined,
                    defaultProjectRef: newThreadContext.defaultProjectRef,
                    handleNewThread: newThreadContext.handleNewThread,
                  });
                } else {
                  openCommandPalette({ open: "new-thread-in" });
                }
              }}
              newThreadDisabled={projects.length === 0}
              newThreadShortcutLabel={null}
              newThreadInProjectShortcutLabel={null}
              showNewThreadInProjectHint={projects.length > 1}
              searchInputRef={searchInputRef}
              searchQuery={query}
              searchLabel={gt`Search tots and threads`}
              onSearchQueryChange={setQuery}
              onSearchKeyDown={(event) => {
                if (event.key === "Escape" && query.length > 0) {
                  event.preventDefault();
                  setQuery("");
                }
              }}
              isSearching={query.length > 0}
              searchResultCount={0}
              activeSearchResultIndex={0}
              onClearSearch={() => setQuery("")}
            />
          </SidebarGroup>
        ),
        states: (
          <>
            {queries.map((entry) => {
              const label = labelByEnvironment.get(entry.environmentId) ?? entry.environmentId;
              return entry.error ? (
                <BotsState
                  key={entry.environmentId}
                  title={gt`Could not load tots from ${{ label }}`}
                  description={entry.error}
                  retry={entry.refresh}
                />
              ) : entry.isLoading && entry.data === null ? (
                <BotsState key={entry.environmentId} title={gt`Loading tots…`} />
              ) : null;
            })}
            {environments
              .filter((environment) => environment.connection.phase !== "connected")
              .map((environment) => (
                <BotsState
                  key={environment.environmentId}
                  title={gt`${{ label: environment.label }} is disconnected`}
                  description={gt`Reconnect to message these tots.`}
                />
              ))}
          </>
        ),
      }}
    />
  );
}

export function BotListItem({
  entry: { bot, shell, attention, activityAt, environmentId },
  selected,
  environmentLabel,
  refresh,
  onSelect,
}: {
  readonly entry: MainViewBotEntry;
  readonly selected: boolean;
  readonly environmentLabel: string | undefined;
  readonly refresh: (() => void) | undefined;
  readonly onSelect: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const now = useNowMinute();
  const status = botThreadShellStatus(shell, bot);
  const working = status === "working";
  const quiet = attention === null;
  const error = shell?.source.lastError?.trim();
  const openItems = groupOpenItems(shell?.openItems ?? []).open;
  const detail =
    attention === "needs-you"
      ? shell?.hasPendingApprovals
        ? gt`Needs approval`
        : shell?.hasPendingUserInput
          ? gt`Needs input`
          : openItems.length === 1
            ? openItems[0]!.title
            : gt`${plural({ count: countOpenItems(shell?.openItems) }, { one: part`${n} open item`, other: part`${n} open items` })}`
      : attention === "failed"
        ? error
          ? gt`Failed · ${{ error }}`
          : gt`Failed`
        : attention === "unread"
          ? (bot.lastReply?.text ?? gt`Unread reply`)
          : (bot.lastReply?.text ?? null);
  const name = bot.paused ? gt`${{ name: bot.name }} · paused` : bot.name;
  const time = working
    ? gt`working…`
    : activityAt === null
      ? ""
      : formatRelativeTimeLabel(activityAt, Date.parse(`${now}:00.000Z`), m);
  const [menuOpen, setMenuOpen] = useState(false);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const setThreadGroups = useSetThreadGroups();
  const groupedShell = canOperate && shell?.group ? shell : null;
  const wasWorking = useRef(working);
  useEffect(() => {
    if (wasWorking.current && !working) refresh?.();
    wasWorking.current = working;
  }, [working, refresh]);
  return (
    <li
      className="flex items-center"
      onContextMenu={
        groupedShell
          ? (event) => {
              event.preventDefault();
              setMenuOpen(true);
            }
          : undefined
      }
    >
      <button
        type="button"
        aria-current={selected ? "page" : undefined}
        aria-label={[name, environmentLabel, detail, time].filter(Boolean).join(", ")}
        className={cn(
          "flex w-full min-w-0 gap-3 rounded-md px-3 text-left hover:bg-accent/60",
          "items-center py-2",
          selected && "bg-accent",
        )}
        onClick={onSelect}
      >
        <BotAvatar
          name={bot.name}
          size="lg"
          mood={totMood({ status, needsYou: attention === "needs-you", paused: bot.paused })}
        />
        <span className="min-w-0 flex-1">
          <span className="flex min-h-5 items-center gap-2">
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-sm",
                quiet ? "text-foreground" : "font-semibold text-foreground",
              )}
            >
              {name}
            </span>
            {!quiet ? <span className="size-1.5 shrink-0 rounded-full bg-primary" /> : null}
            {time ? <span className="shrink-0 text-xs text-muted-foreground">{time}</span> : null}
          </span>
          {detail !== null ? (
            <span
              className={cn(
                "line-clamp-2 text-xs",
                quiet ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {detail}
            </span>
          ) : null}
        </span>
      </button>
      {groupedShell ? (
        <Menu open={menuOpen} onOpenChange={setMenuOpen}>
          <MenuTrigger
            render={
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`More actions for ${{ name }}`}
              />
            }
          >
            <EllipsisIcon />
          </MenuTrigger>
          <MenuPopup align="end">
            <MenuItem onClick={() => void setThreadGroups(ungrouped([groupedShell]))}>
              {gt`Remove from group`}
            </MenuItem>
          </MenuPopup>
        </Menu>
      ) : null}
    </li>
  );
}

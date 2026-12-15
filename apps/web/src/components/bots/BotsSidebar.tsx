import {
  mainViewSearchDetail,
  mainViewEntryDetail,
  mainViewThreadRef,
  type MainViewBotEntry,
} from "@t3tools/client-runtime/state/bot-conversation";
import { projectKey, threadKey } from "@t3tools/client-runtime/state/entities";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";
import { ArrowLeftIcon, InboxIcon, MessagesSquareIcon } from "lucide-react";
import { useRef, useState } from "react";

import { openCommandPalette } from "../../commandPaletteBus";
import { useHandleNewThread } from "../../hooks/useHandleNewThread";
import { useNowMinute } from "../../hooks/useNowMinute";
import { cn } from "../../lib/utils";
import { startNewThreadFromContext } from "../../lib/chatThreadActions";
import { useRightPanelStore } from "../../rightPanelStore";
import { useSearchQueryHistoryStore } from "../../searchQueryHistoryStore";
import { useProjects } from "../../state/entities";
import { useEnvironments } from "../../state/environments";
import { formatRelativeTimeLabel } from "../../timestampFormat";
import Sidebar from "../Sidebar";
import { SidebarThreadHeader } from "../sidebar/SidebarThreadHeader";
import { useNavigateToMainApp } from "../sidebar/mainAppLocation";
import type { SidebarRouteReveal } from "../sidebar/routeReveal";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { SidebarGroup, useSidebar } from "../ui/sidebar";
import { BotAvatar } from "./BotAvatar";
import { useBotsData } from "./BotsDataProvider";
import { BotsState } from "./BotsState";
import { parseBotsSearch, pinnedThreadDestination, resolveBotSelection } from "./botNavigation";
import { useBotsInbox } from "./useEnvironmentBots";

export function BotsSidebar() {
  const gt = useGT();
  const { bots, queries } = useBotsData();
  const { environments } = useEnvironments();
  const inbox = useBotsInbox();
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
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const needsYouCount = inbox["needs-you"].length;
  const searchQuery = query.trim().toLocaleLowerCase();
  const labelByEnvironment = new Map(
    environments.map((entry) => [entry.environmentId, entry.label]),
  );
  const projectNames = new Map(
    projects.map((project) => [
      projectKey({ environmentId: project.environmentId, projectId: project.id }),
      project.title,
    ]),
  );
  const results = searchQuery
    ? inbox.entries.flatMap((entry) => {
        const ref = mainViewThreadRef(entry);
        const shell = entry.kind === "bot" ? entry.shell : entry.thread;
        const project = shell ? projectNames.get(projectKey(shell)) : undefined;
        const environment = labelByEnvironment.get(ref.environmentId);
        const detail = mainViewSearchDetail(entry, searchQuery, [project, environment]);
        if (detail === null) return [];
        const question = shell?.openItems.find(
          (item) => item.status === "open" && item.title === detail,
        );
        return [
          { entry, ref, key: threadKey(ref), question, detail: detail || project, environment },
        ];
      })
    : [];
  const activeIndex = Math.max(
    0,
    results.findIndex((result) => result.key === highlightKey),
  );
  const changeQuery = (value: string) => {
    setQuery(value);
    setHighlightKey(null);
  };
  const choose = (result: (typeof results)[number]) => {
    const { entry, ref } = result;
    useSearchQueryHistoryStore.getState().remember(query);
    changeQuery("");
    closeMobileSidebar();
    if (result.question) useRightPanelStore.getState().open(ref, "open-items");
    const hash = result.question?.id ?? "";
    if (entry.kind === "bot") {
      void navigate({ to: "/bots", search: { env: entry.environmentId, bot: entry.bot.id }, hash });
    } else {
      void navigate({ ...pinnedThreadDestination(ref), hash });
    }
  };

  return (
    <Sidebar
      routeReveal={routeReveal}
      mainView={{
        searching: searchQuery.length > 0,
        items: searchQuery
          ? []
          : inbox.activity.map((entry) =>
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
            <div className="mb-2 grid grid-cols-[minmax(0,max-content)_minmax(0,max-content)] items-center justify-between gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  closeMobileSidebar();
                  void navigateToMainApp();
                }}
              >
                <ArrowLeftIcon />
                <span className="truncate">{gt`Threads`}</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  changeQuery("");
                  closeMobileSidebar();
                  void navigate({ to: "/bots", search: {} });
                }}
              >
                <InboxIcon />
                <span className="truncate">{gt`Inbox`}</span>
                {needsYouCount > 0 ? <Badge size="sm">{needsYouCount}</Badge> : null}
              </Button>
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
              searchLabel={gt`Search bots and threads`}
              onSearchQueryChange={changeQuery}
              onSearchKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                if (event.key === "Escape" && query) {
                  event.preventDefault();
                  event.stopPropagation();
                  changeQuery("");
                  return;
                }
                if (!results.length) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  choose(results[activeIndex]!);
                } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                  event.preventDefault();
                  const step = event.key === "ArrowDown" ? 1 : -1;
                  const index = (activeIndex + step + results.length) % results.length;
                  setHighlightKey(results[index]!.key);
                  event.currentTarget.ownerDocument
                    .getElementById(`sidebar-thread-search-result-${index}`)
                    ?.scrollIntoView({ block: "nearest" });
                }
              }}
              isSearching={query.length > 0}
              searchResultCount={results.length}
              activeSearchResultIndex={activeIndex}
              onClearSearch={() => changeQuery("")}
            />
          </SidebarGroup>
        ),
        states: (
          <>
            {searchQuery ? (
              <SidebarGroup>
                {results.length === 0 ? (
                  <p
                    role="status"
                    className="py-6 text-center text-xs text-sidebar-muted-foreground"
                  >{gt`No matches found`}</p>
                ) : (
                  <ul
                    id="sidebar-thread-search-results"
                    role="listbox"
                    aria-label={gt`Search bots and threads`}
                    className="flex flex-col gap-0.5"
                  >
                    {results.map((result, index) => {
                      const { entry, detail, environment } = result;
                      const title = entry.kind === "bot" ? entry.bot.name : entry.thread.title;
                      return (
                        <li key={result.key} role="presentation">
                          <button
                            type="button"
                            role="option"
                            tabIndex={-1}
                            id={`sidebar-thread-search-result-${index}`}
                            aria-selected={index === activeIndex}
                            onPointerMove={() => setHighlightKey(result.key)}
                            onClick={() => choose(result)}
                            className="flex w-full min-w-0 items-start gap-2.5 rounded-md px-2 py-2 text-start text-sm aria-selected:bg-primary/10 aria-selected:ring-1 aria-selected:ring-primary/25 aria-selected:ring-inset"
                          >
                            {entry.kind === "bot" ? (
                              <BotAvatar name={title} size="sm" />
                            ) : (
                              <MessagesSquareIcon className="mt-0.5 size-4 shrink-0 text-icon-muted" />
                            )}
                            <span className="min-w-0 flex-1">
                              <span dir="auto" className="block truncate">
                                {title}
                              </span>
                              <span
                                dir="auto"
                                className="block truncate text-xs text-sidebar-muted-foreground"
                              >
                                {[
                                  detail,
                                  environments.length > 1 && environment !== detail
                                    ? environment
                                    : null,
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </SidebarGroup>
            ) : null}
            {queries.map((entry) => {
              const label = labelByEnvironment.get(entry.environmentId) ?? entry.environmentId;
              return entry.error ? (
                <BotsState
                  key={entry.environmentId}
                  title={gt`Could not load bots from ${{ label }}`}
                  description={entry.error}
                  retry={entry.refresh}
                />
              ) : entry.isLoading && entry.data === null ? (
                <BotsState key={entry.environmentId} title={gt`Loading bots…`} />
              ) : null;
            })}
            {environments
              .filter((environment) => environment.connection.phase !== "connected")
              .map((environment) => (
                <BotsState
                  key={environment.environmentId}
                  title={gt`${{ label: environment.label }} is disconnected`}
                  description={gt`Reconnect to message these bots.`}
                />
              ))}
          </>
        ),
      }}
    />
  );
}

function BotListItem({
  entry,
  selected,
  environmentLabel,
  onSelect,
}: {
  readonly entry: MainViewBotEntry;
  readonly selected: boolean;
  readonly environmentLabel: string | undefined;
  readonly onSelect: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const now = useNowMinute();
  const { bot, shell, attention, activityAt, working } = entry;
  const quiet = attention === null;
  const detail = mainViewEntryDetail(entry, m);
  const name = bot.paused ? gt`${{ name: bot.name }} · paused` : bot.name;
  const time = working
    ? gt`working…`
    : activityAt === null
      ? ""
      : formatRelativeTimeLabel(activityAt, Date.parse(`${now}:00.000Z`), m);
  return (
    <li>
      <button
        type="button"
        data-sidebar-row={`bot:${entry.environmentId}:${bot.id}`}
        aria-current={selected ? "page" : undefined}
        aria-label={[name, environmentLabel, shell?.group?.name, detail, time]
          .filter(Boolean)
          .join(", ")}
        className={cn(
          "flex w-full min-w-0 gap-3 rounded-md px-3 text-left hover:bg-accent/60",
          quiet ? "items-center py-1" : "items-start py-2",
          selected && "bg-accent",
        )}
        onClick={onSelect}
      >
        <BotAvatar name={bot.name} size={quiet ? "xs" : "sm"} />
        <span className="min-w-0 flex-1">
          <span className="flex min-h-5 items-center gap-2">
            <span
              className={cn(
                "min-w-0 flex-1 truncate text-sm",
                quiet ? "text-muted-foreground" : "text-foreground",
              )}
            >
              {name}
            </span>
            {!quiet ? (
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  attention === "failed" ? "bg-destructive" : "bg-primary",
                )}
              />
            ) : null}
            {time ? <span className="shrink-0 text-xs text-muted-foreground">{time}</span> : null}
          </span>
          {environmentLabel ? (
            <span className="block truncate text-xs text-muted-foreground">{environmentLabel}</span>
          ) : null}
          {shell?.group ? (
            <span className="block truncate text-xs text-muted-foreground">{shell.group.name}</span>
          ) : null}
          {detail !== null ? (
            <span className="block truncate text-xs text-foreground">{detail}</span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

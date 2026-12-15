import {
  botThreadShellStatus,
  pinnedBotMenuThreads,
  mainViewEntries,
  mainViewSearchDetail,
  mainViewRequestLabel,
  botThreadShellStatusLabel,
  botNeedsYou,
  botHasUnreadReply,
} from "@t3tools/client-runtime/state/bot-conversation";
import { countOpenItems } from "@t3tools/client-runtime/state/open-items";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react-native";
import { useMemo } from "react";
import { Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { scopedThreadKey } from "../../lib/scopedEntities";
import { relativeTime } from "../../lib/time";
import { HomeInboxRow } from "./HomeInbox";
import { SortableBotList } from "../bots/SortableBotList";
import { HomeBotComposer } from "./HomeBotComposer";
import type { useHomeBots } from "./useHomeBots";

export function HomeBotsSection(props: {
  readonly bots: ReturnType<typeof useHomeBots>;
  readonly threads: ReadonlyArray<EnvironmentThreadShell>;
  readonly environmentLabels: ReadonlyMap<string, string>;
  readonly now: number;
  readonly onSelectThread: (thread: EnvironmentThreadShell) => void;
  readonly searchQuery: string;
  readonly onSelectBot: (environmentId: EnvironmentId, botId: string) => void;
}) {
  const gt = useGT();
  const query = props.searchQuery.trim().toLocaleLowerCase();
  const shells = useMemo(
    () =>
      new Map(
        props.bots.bots.length === 0
          ? []
          : props.threads.map((thread) => [
              scopedThreadKey(thread.environmentId, thread.id),
              thread,
            ]),
      ),
    [props.bots.bots.length, props.threads],
  );
  const groups = useMemo(() => {
    const byEnvironment = new Map<EnvironmentId, ReturnType<typeof useHomeBots>["bots"]>();
    for (const entry of props.bots.bots) {
      const group = byEnvironment.get(entry.environmentId) ?? [];
      byEnvironment.set(entry.environmentId, [...group, entry]);
    }
    return [...byEnvironment].map(([environmentId, entries]) => ({
      environmentId,
      entries,
      bots: entries.map((entry) => entry.bot),
    }));
  }, [props.bots.bots]);
  const matches = query
    ? mainViewEntries({ threads: props.threads, bots: props.bots.bots }).flatMap((entry) => {
        if (entry.kind !== "bot") return [];
        const environment =
          props.environmentLabels.size > 1
            ? props.environmentLabels.get(entry.environmentId)
            : undefined;
        const match = mainViewSearchDetail(entry, query, [environment]);
        return match === null ? [] : [{ entry, match, environment }];
      })
    : null;
  const pins = pinnedBotMenuThreads(props.threads, props.bots.bots, props.searchQuery);
  const showBots = matches ? matches.length > 0 : groups.length > 0 || props.bots.errors.length > 0;
  if (!showBots && pins.length === 0) return null;
  return (
    <View className="mb-4 px-4">
      {showBots ? (
        <Text
          accessibilityRole="header"
          className="px-1 pb-2 text-sm font-t3-medium text-foreground-muted"
        >
          {gt`Bots`}
        </Text>
      ) : null}
      {matches ? (
        matches.map(({ entry, match, environment }) => (
          <HomeInboxRow
            key={scopedThreadKey(entry.environmentId, entry.bot.homeThreadId)}
            entry={entry}
            now={props.now}
            view="search"
            match={match}
            environment={environment}
            project={undefined}
            onOpen={() => props.onSelectBot(entry.environmentId, entry.bot.id)}
            onEditGroup={undefined}
          />
        ))
      ) : (
        <>
          <HomeBotControls
            bots={props.bots}
            environmentLabels={props.environmentLabels}
            onSelectBot={props.onSelectBot}
          />
          {groups.map(({ environmentId, entries, bots }) => (
            <SortableBotList
              key={environmentId}
              environmentId={environmentId}
              bots={bots}
              renderBot={(bot) => (
                <HomeBotRow
                  entry={entries.find((entry) => entry.bot.id === bot.id)!}
                  shell={shells.get(scopedThreadKey(environmentId, bot.homeThreadId))}
                  environmentLabel={
                    props.environmentLabels.size > 1
                      ? props.environmentLabels.get(environmentId)
                      : undefined
                  }
                  now={props.now}
                  onSelectBot={props.onSelectBot}
                />
              )}
            />
          ))}
        </>
      )}
      {pins.length > 0 ? (
        <View>
          <Text
            accessibilityRole="header"
            className="px-1 pt-4 pb-2 text-sm font-t3-medium text-foreground-muted"
          >
            {gt`Pinned threads`}
          </Text>
          {pins.map((thread) => (
            <Pressable
              key={scopedThreadKey(thread.environmentId, thread.id)}
              accessibilityRole="button"
              className="border-b border-border-subtle px-1 py-3 active:opacity-70"
              onPress={() => props.onSelectThread(thread)}
            >
              <Text numberOfLines={1} className="text-base font-t3-medium text-foreground">
                {thread.title}
              </Text>
              {props.environmentLabels.size > 1 ? (
                <Text className="text-sm text-foreground-muted">
                  {props.environmentLabels.get(thread.environmentId) ?? thread.environmentId}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function HomeBotRow(props: {
  readonly entry: ReturnType<typeof useHomeBots>["bots"][number];
  readonly shell: EnvironmentThreadShell | undefined;
  readonly environmentLabel: string | undefined;
  readonly now: number;
  readonly onSelectBot: (environmentId: EnvironmentId, botId: string) => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const { bot, environmentId } = props.entry;
  const needsYou = botNeedsYou(props.shell);
  const unread = botHasUnreadReply(bot, props.shell);
  const status = botThreadShellStatus(props.shell, bot);
  const openItemCount = countOpenItems(props.shell?.openItems);
  const statusText =
    mainViewRequestLabel(props.shell, resolve) ?? botThreadShellStatusLabel(status, resolve);
  const lastActivity = props.shell?.latestRun?.completedAt ?? props.shell?.updatedAt ?? null;
  const time = lastActivity ? relativeTime(lastActivity, props.now, resolve) : gt`Idle`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        bot.name,
        props.environmentLabel,
        bot.paused && gt`Paused`,
        needsYou ? gt`Needs you` : unread && gt`Unread reply`,
        statusText ?? time,
      ]
        .filter(Boolean)
        .join(", ")}
      className="flex-row items-center gap-3 border-b border-border-subtle px-1 py-3 active:opacity-70"
      onPress={() => props.onSelectBot(environmentId, bot.id)}
    >
      <View className="size-10 items-center justify-center rounded-full bg-subtle">
        <Text className="text-lg font-t3-medium text-foreground">
          {bot.name.slice(0, 1).toUpperCase()}
        </Text>
      </View>
      <View className="min-w-0 flex-1">
        <View className="flex-row items-center gap-2">
          <Text
            numberOfLines={1}
            className={
              needsYou || unread
                ? "min-w-0 flex-1 text-base font-t3-bold text-foreground"
                : "min-w-0 flex-1 text-base font-t3-medium text-foreground"
            }
          >
            {bot.name}
          </Text>
          {needsYou || unread ? <View className="size-2 rounded-full bg-primary" /> : null}
          {openItemCount > 0 ? (
            <View className="min-w-5 items-center rounded-full bg-primary px-1.5">
              <Text className="text-xs font-t3-medium tabular-nums text-primary-foreground">
                {openItemCount}
              </Text>
            </View>
          ) : null}
          {bot.paused ? <Text className="text-xs text-foreground-muted">{gt`Paused`}</Text> : null}
          {lastActivity ? <Text className="text-xs text-foreground-muted">{time}</Text> : null}
        </View>
        <Text
          numberOfLines={1}
          className={
            needsYou || unread ? "text-sm text-foreground" : "text-sm text-foreground-muted"
          }
        >
          {props.environmentLabel ? `${props.environmentLabel} · ` : ""}
          {statusText ?? bot.lastReply?.text ?? gt`Open conversation`}
        </Text>
      </View>
    </Pressable>
  );
}

export function HomeBotControls({
  bots,
  environmentLabels,
  onSelectBot,
}: Pick<Parameters<typeof HomeBotsSection>[0], "bots" | "environmentLabels" | "onSelectBot">) {
  const gt = useGT();
  return (
    <>
      {bots.bots.length > 0 ? (
        <HomeBotComposer
          bots={bots.bots}
          environmentLabels={environmentLabels}
          onSent={onSelectBot}
        />
      ) : null}
      {bots.errors.map((entry) => (
        <View key={entry.environmentId} className="flex-row items-center gap-3 py-3">
          <Text accessibilityRole="alert" className="min-w-0 flex-1 text-sm text-danger-foreground">
            {environmentLabels.size > 1 ? `${environmentLabels.get(entry.environmentId)} · ` : ""}
            {gt`Could not load bots`} · {entry.error}
          </Text>
          <Pressable accessibilityRole="button" onPress={entry.refresh} className="p-2">
            <Text className="text-sm text-primary-text">{gt`Try again`}</Text>
          </Pressable>
        </View>
      ))}
    </>
  );
}

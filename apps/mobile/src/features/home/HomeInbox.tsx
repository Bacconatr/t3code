import { useNavigation } from "@react-navigation/native";
import {
  mainViewThreadRef,
  mainViewEntryDetail,
  type mainViewInbox,
  type MainViewEntry,
  type MainViewFilter,
} from "@t3tools/client-runtime/state/bot-conversation";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts";
import { useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { IconButton } from "../../components/ui/IconButton";
import { cn } from "../../lib/cn";
import { relativeTime } from "../../lib/time";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";

export function HomeInboxFilters({
  inbox,
  selected,
  onSelect,
}: {
  readonly inbox: ReturnType<typeof mainViewInbox>;
  readonly selected: MainViewFilter | null;
  readonly onSelect: (filter: MainViewFilter | null) => void;
}) {
  const gt = useGT();
  const filters = [
    { id: null, label: gt`All` },
    { id: "needs-you", label: gt`Needs you` },
    { id: "updates", label: gt`Updates` },
    { id: "working", label: gt`Working` },
    { id: "resolved", label: gt`Resolved` },
  ] as const;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="items-center gap-1 px-2 pb-1"
    >
      {filters.map(({ id, label }) => {
        const active = id === selected;
        const count = id === null ? null : inbox[id].length;
        return (
          <Pressable
            key={id ?? "all"}
            accessibilityRole="button"
            accessibilityLabel={count === null ? label : `${label}, ${count}`}
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(active ? null : id)}
            className="min-h-[48px] min-w-[48px] justify-center active:opacity-70"
          >
            <View
              className={cn(
                "min-h-9 flex-row items-center justify-center gap-1 rounded-full px-2",
                active ? "bg-primary" : "bg-subtle",
              )}
            >
              <Text
                className={cn(
                  "font-t3-medium text-sm",
                  active ? "text-primary-foreground" : "text-foreground",
                )}
              >
                {label}
              </Text>
              {count !== null && count > 0 ? (
                <Text
                  className={cn(
                    "text-xs font-t3-bold",
                    active
                      ? "text-primary-foreground"
                      : id === "needs-you" && count
                        ? "text-primary-text"
                        : "text-foreground-muted",
                  )}
                >
                  {count}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function HomeInboxRow({
  entry,
  now,
  project,
  environment,
  view,
  match,
  onOpen,
  onEditGroup,
}: {
  readonly entry: MainViewEntry;
  readonly now: number;
  readonly project: string | undefined;
  readonly environment: string | undefined;
  readonly view: MainViewFilter | "search" | null;
  readonly match: string | null;
  readonly onOpen: () => void;
  readonly onEditGroup: (() => void) | undefined;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigation = useNavigation();
  const { attention, activityAt, working } = entry;
  const shell = entry.kind === "bot" ? entry.shell : entry.thread;
  const bot = entry.kind === "bot" ? entry.bot : null;
  const question = shell?.openItems?.find(
    (item) => item.status === "open" && (view !== "search" || item.title === match),
  );
  const showQuestion = question && (view === "needs-you" || view === "search");
  const status = mainViewEntryDetail(entry, m);
  const detail = match || (showQuestion ? question.title : status);
  const name =
    entry.kind === "thread"
      ? entry.thread.title
      : entry.bot.paused
        ? gt`${{ name: entry.bot.name }} · paused`
        : entry.bot.name;
  const time = working ? gt`working…` : activityAt === null ? "" : relativeTime(activityAt, now, m);
  const metadata = [view && project, shell?.group?.name, environment, showQuestion && status]
    .filter((value) => value && value !== detail)
    .join(" · ");
  const hue = [...name].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 360, 7);
  const quiet = attention === null && !working && !view;
  const showItems = showQuestion || view === "resolved";
  const openItems = () =>
    navigation.navigate("ThreadOpenItems", {
      ...mainViewThreadRef(entry),
      showResolved: view === "resolved",
      ...(question && showQuestion ? { focusItemId: question.id } : {}),
    });
  return (
    <View className="flex-row items-center px-4">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[name, metadata, detail, time].filter(Boolean).join(", ")}
        accessibilityActions={
          onEditGroup ? [{ name: "editGroup", label: gt`Edit thread group` }] : undefined
        }
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "editGroup") onEditGroup?.();
        }}
        onLongPress={onEditGroup}
        className="min-h-[48px] min-w-0 flex-1 flex-row items-start gap-2.5 py-3 active:opacity-70"
        onPress={showItems ? openItems : onOpen}
      >
        {bot ? (
          <View
            className="size-6 items-center justify-center rounded-full"
            style={{ backgroundColor: `hsl(${hue}, 45%, 45%)` }}
          >
            <Text className="text-xs font-t3-medium text-white">
              {bot.name.trim().charAt(0).toUpperCase() || "?"}
            </Text>
          </View>
        ) : (
          <View className="size-6 items-center justify-center rounded-full bg-subtle">
            <SymbolView name="bubble.left" size={16} tintColorClassName="accent-icon-muted" />
          </View>
        )}
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="min-h-6 flex-row items-center gap-2">
            <Text
              numberOfLines={1}
              className={cn(
                "min-w-0 flex-1 text-base",
                quiet ? "text-foreground-muted" : "font-t3-medium text-foreground",
              )}
            >
              {name}
            </Text>
            {attention ? (
              <View
                className={cn(
                  "size-1.5 rounded-full",
                  attention === "failed" ? "bg-danger" : "bg-primary",
                )}
              />
            ) : null}
            {time ? <Text className="text-xs text-foreground-muted">{time}</Text> : null}
          </View>
          {metadata ? (
            <Text numberOfLines={1} className="text-xs text-foreground-muted">
              {metadata}
            </Text>
          ) : null}
          {detail ? (
            <Text
              numberOfLines={view ? 2 : 1}
              className={cn("text-sm", showQuestion ? "text-foreground" : "text-foreground-muted")}
            >
              {detail}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {showItems ? (
        <IconButton
          icon="chevron.right"
          accessibilityLabel={gt`Open ${{ name }}`}
          onPress={onOpen}
        />
      ) : view === "updates" && activityAt ? (
        <MarkRead entry={entry} name={name} time={activityAt} />
      ) : null}
    </View>
  );
}

function MarkRead({
  entry,
  name,
  time,
}: {
  readonly entry: MainViewEntry;
  readonly name: string;
  readonly time: string;
}) {
  const gt = useGT();
  const { environmentId, threadId } = mainViewThreadRef(entry);
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const visit = useAtomCommand(threadEnvironment.visit, "mark as read");
  const [pending, setPending] = useState(false);
  if (!canOperate) return null;
  const markRead = async () => {
    setPending(true);
    await visit({ environmentId, input: { threadId, visitedAt: time } }).finally(() =>
      setPending(false),
    );
  };
  return (
    <IconButton
      icon="checkmark"
      disabled={pending}
      accessibilityLabel={gt`Mark ${{ name }} as read`}
      onPress={() => void markRead()}
    />
  );
}

import { useAtomMount } from "@effect/atom-react";
import {
  NavigationRouteContext,
  useNavigation,
  useRoute,
  type StaticScreenProps,
} from "@react-navigation/native";
import { connectionStatusText } from "@t3tools/client-runtime/connection";
import { conversationThreadHistory } from "@t3tools/client-runtime/state/thread-history-merge";
import {
  createBotChatProjector,
  createBotChatHistoryLoader,
} from "@t3tools/client-runtime/state/bot-chat-rows";
import {
  botChatHistoryStart,
  botWorkingLabel,
} from "@t3tools/client-runtime/state/bot-conversation";
import { AuthOrchestrationOperateScope, EnvironmentId, type BotSummary } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { Keyboard, Pressable, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { AppBar } from "../../components/ui/AppBar";
import { ScreenHeaderButton } from "../../components/ui/ScreenHeaderButton";
import { useEnvironmentServerConfig } from "../../state/entities";
import { useThreadServerBrowserTabs } from "../../state/preview";
import { useEnvironmentPresentation } from "../../state/presentation";
import { useEnvironmentScope } from "../../state/session";
import { useEnvironmentThread, threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useWorkspaceEnvironmentIds } from "../../state/workspace";
import { latestBrowserTab } from "../browser/browserTabs";
import { ThreadRouteScreen } from "../threads/ThreadRouteScreen";
import { createBotFeedFilter } from "./botFeed";
import { useBotDetail, useBots } from "./useBots";

type BotChatRouteProps = StaticScreenProps<{
  readonly environmentId: string;
  readonly botId: string;
}>;

export function BotChatRouteScreen({ route }: BotChatRouteProps) {
  const environmentId = EnvironmentId.make(route.params.environmentId);
  return (
    <ScopedBotChat
      key={JSON.stringify([environmentId, route.params.botId])}
      environmentId={environmentId}
      botId={route.params.botId}
    />
  );
}

function ScopedBotChat(props: { readonly environmentId: EnvironmentId; readonly botId: string }) {
  const gt = useGT();
  const resolve = useMessages();
  const { presentation } = useEnvironmentPresentation(props.environmentId);
  const connected = presentation?.connection.phase === "connected";
  const connectionFailed =
    presentation?.connection.phase === "error" ||
    presentation?.connection.phase === "unsupported" ||
    presentation?.connection.error != null;
  const connectionReason = connected
    ? null
    : presentation === null
      ? gt`Environment unavailable. Reconnect to message this bot.`
      : `${connectionStatusText(presentation.connection, resolve)} ${gt`Reconnect to message this bot.`}`;
  const bots = useBots(props.environmentId);
  const bot = bots.data?.bots.find((entry) => entry.id === props.botId);
  const navigation = useNavigation();
  if (!bot || bot.homeThreadMissing)
    return (
      <View className="flex-1 bg-screen">
        <AppBar title={bot?.name ?? gt`Bots`} onBack={() => navigation.goBack()} />
        <Text
          className={
            connectionFailed || (bots.error && connectionReason === null)
              ? "p-6 text-base text-danger-foreground"
              : "p-6 text-base text-foreground-muted"
          }
        >
          {bot
            ? gt`This bot's home thread is missing`
            : (connectionReason ??
              bots.error ??
              (bots.data === null ? gt`Loading…` : gt`Bot unavailable in this environment.`))}
        </Text>
        {bots.error ? (
          <Pressable accessibilityRole="button" onPress={bots.refresh} className="p-6">
            <Text className="text-primary-text">{gt`Try again`}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  return (
    <BotConversation
      key={bot.homeThreadId}
      bot={bot}
      environmentId={props.environmentId}
      refresh={bots.refresh}
    />
  );
}

const botHistory = createBotChatHistoryLoader(threadEnvironment.loadEarlierHistory);

function BotConversation(props: {
  readonly bot: BotSummary;
  readonly environmentId: EnvironmentId;
  readonly refresh: () => void;
}) {
  const { bot, environmentId } = props;
  const threadId = bot.homeThreadId;
  const detail = useBotDetail(environmentId, bot.id);
  const thread = useEnvironmentThread(environmentId, threadId);
  const projection = Option.getOrNull(thread.data);
  const history = conversationThreadHistory(thread.history);
  const resolve = useMessages();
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
  const workingLabel = botWorkingLabel(projection, resolve);
  const ref = { environmentId, threadId };
  useAtomMount(botHistory(projection && thread.status !== "deleted" ? ref : null, history, items));
  const refresh = () => {
    props.refresh();
    detail.refresh();
  };
  const knownEnvironmentIds = useWorkspaceEnvironmentIds();
  const feed = createBotFeedFilter({ items, threadId, knownEnvironmentIds });
  const archived =
    projection !== null ? projection.thread.archivedAt !== null : bot.homeThreadArchived === true;
  const header = (
    <BotHeader bot={bot} environmentId={environmentId} archived={archived} onUnarchived={refresh} />
  );
  const presentation = { header, feed, workingLabel };
  const route = useRoute();
  const threadRoute = { ...route, params: ref };

  return (
    <NavigationRouteContext.Provider value={threadRoute}>
      <ThreadRouteScreen route={threadRoute} presentation={presentation} />
    </NavigationRouteContext.Provider>
  );
}

function BotHeader(props: {
  readonly bot: BotSummary;
  readonly environmentId: EnvironmentId;
  readonly archived: boolean;
  readonly onUnarchived: () => void;
}) {
  const { bot, environmentId } = props;
  const navigation = useNavigation();
  const gt = useGT();
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const serverConfig = useEnvironmentServerConfig(environmentId);
  const browserTabs = useThreadServerBrowserTabs({
    environmentId,
    threadId: bot.homeThreadId,
    enabled: serverConfig?.environment.capabilities.serverBrowser === true,
  });
  const browserTab = latestBrowserTab(browserTabs.tabs);
  const unarchiveThread = useAtomCommand(threadEnvironment.unarchive, "unarchive thread");
  const [unarchiving, setUnarchiving] = useState(false);
  const unarchive = async () => {
    if (unarchiving || !canOperate) return;
    setUnarchiving(true);
    const result = await unarchiveThread({
      environmentId,
      input: { threadId: bot.homeThreadId },
    }).finally(() => setUnarchiving(false));
    if (result._tag === "Success") props.onUnarchived();
  };
  return (
    <AppBar
      title={bot.name}
      subtitle={props.archived ? gt`Home thread archived` : bot.paused ? gt`Paused` : undefined}
      onBack={() => navigation.goBack()}
      trailing={
        browserTab ? (
          <ScreenHeaderButton
            accessibilityLabel={gt`Open browser`}
            icon="globe"
            label={gt`Open browser`}
            onPress={() => {
              Keyboard.dismiss();
              navigation.navigate("ThreadBrowserPreview", {
                environmentId,
                threadId: bot.homeThreadId,
                tabId: browserTab.tabId,
              });
            }}
          />
        ) : null
      }
      actions={[
        ...(props.archived && canOperate
          ? [
              {
                accessibilityLabel: unarchiving ? gt`Unarchiving…` : gt`Unarchive home thread`,
                icon: "archivebox" as const,
                onPress: () => void unarchive(),
              },
            ]
          : []),
        {
          accessibilityLabel: gt`About ${{ name: bot.name }}`,
          icon: "info.circle" as const,
          onPress: () => navigation.navigate("BotInfo", { environmentId, botId: bot.id }),
        },
      ]}
    />
  );
}

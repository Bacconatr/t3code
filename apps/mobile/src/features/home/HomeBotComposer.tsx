import { useAtom } from "@effect/atom-react";
import {
  BOT_ROUTE_DEBOUNCE_MS,
  EMPTY_BOT_MESSAGE,
  botMessageDraft,
  botMessageRecipient,
  botRouteKey,
  botRouteRequest,
} from "@t3tools/client-runtime/state/bot-conversation";
import { AuthOrchestrationOperateScope, CommandId, MessageId } from "@t3tools/contracts";
import type { EnvironmentId } from "@t3tools/contracts";
import { useGT } from "gt-react-native";
import { useState } from "react";
import { Alert, Pressable, TextInput, View } from "react-native";

import { SymbolView } from "../../components/ui/AppSymbol";
import { AppText as Text } from "../../components/ui/AppText";
import { ControlPill } from "../../components/ui/ControlPill";
import { Menu } from "../../components/ui/Menu";
import { makeQueuedMessageMetadata } from "../../lib/commandMetadata";
import { appAtomRegistry } from "../../state/atom-registry";
import { useDebouncedValue } from "../../state/queries";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentsWithScope } from "../../state/session";
import { enqueueThreadOutboxMessage } from "../../state/thread-outbox";
import type { useHomeBots } from "./useHomeBots";

export function HomeBotComposer(props: {
  readonly bots: ReturnType<typeof useHomeBots>["bots"];
  readonly environmentLabels: ReadonlyMap<string, string>;
  readonly onSent: (environmentId: EnvironmentId, botId: string) => void;
}) {
  const gt = useGT();
  const { bots } = props;
  const draftAtom = botMessageDraft(bots);
  const [draft, setDraft] = useAtom(draftAtom);
  const { text, picked, sending } = draft;
  const [focused, setFocused] = useState(false);
  const expanded = focused || text.length > 0 || picked !== null;
  const writable = useEnvironmentsWithScope(bots, AuthOrchestrationOperateScope);
  const request = botRouteRequest(
    bots,
    picked,
    text,
    useDebouncedValue(text, BOT_ROUTE_DEBOUNCE_MS),
  );
  const route = useEnvironmentQuery(
    request && writable.has(request.environmentId) ? serverEnvironment.bots.route(request) : null,
  );
  const chosen = botMessageRecipient(
    bots,
    picked,
    request,
    route.isSuccess && !route.isPending ? route.data : null,
  );
  const multiple = new Set(bots.map((entry) => entry.environmentId)).size > 1;
  const label =
    chosen && multiple
      ? `${chosen.bot.name} · ${props.environmentLabels.get(chosen.environmentId) ?? chosen.environmentId}`
      : chosen?.bot.name;
  const message = text.trim();
  const canSend =
    chosen !== null && writable.has(chosen.environmentId) && message.length > 0 && !sending;

  const send = async () => {
    if (!chosen || !canSend || appAtomRegistry.get(draftAtom) !== draft) return;
    const metadata = makeQueuedMessageMetadata();
    setDraft({ ...draft, sending: true });
    try {
      await enqueueThreadOutboxMessage({
        environmentId: chosen.environmentId,
        threadId: chosen.bot.homeThreadId,
        messageId: MessageId.make(metadata.messageId),
        commandId: CommandId.make(metadata.commandId),
        text: message,
        attachments: [],
        createdAt: metadata.createdAt,
      });
    } catch (error) {
      setDraft(draft);
      Alert.alert(
        gt`Could not send`,
        error instanceof Error ? error.message : gt`Failed to save the message.`,
      );
      return;
    }
    setDraft(EMPTY_BOT_MESSAGE);
    props.onSent(chosen.environmentId, chosen.bot.id);
  };

  return (
    <View
      className={
        expanded
          ? "gap-1 rounded-2xl border border-border-subtle px-3 py-2"
          : "flex-row items-center gap-1 rounded-2xl border border-border-subtle py-1 pl-3 pr-1"
      }
    >
      <TextInput
        accessibilityLabel={gt`Message a bot`}
        editable={!sending}
        value={text}
        onChangeText={(text) => setDraft({ ...draft, text })}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        multiline
        textAlignVertical={expanded ? "top" : "center"}
        maxLength={8_000}
        placeholder={expanded ? gt`What do you need?` : gt`Message a bot`}
        placeholderTextColorClassName="accent-foreground-muted"
        className={
          expanded
            ? "max-h-32 min-h-[48px] font-sans text-base text-foreground"
            : "min-h-[48px] min-w-0 flex-1 font-sans text-base text-foreground"
        }
      />
      <View className="flex-row items-center justify-between gap-2">
        <Menu
          title={gt`Send to`}
          actions={[
            ...(!multiple && bots.length > 1
              ? [
                  {
                    id: "auto",
                    title: gt`Automatic`,
                    state: picked === null ? ("on" as const) : ("off" as const),
                  },
                ]
              : []),
            ...bots.map((entry) => ({
              id: botRouteKey(entry),
              title: entry.bot.name,
              subtitle: multiple ? props.environmentLabels.get(entry.environmentId) : undefined,
              state: picked === botRouteKey(entry) ? ("on" as const) : ("off" as const),
              attributes: {
                disabled: Boolean(
                  entry.bot.homeThreadMissing ||
                  entry.bot.homeThreadArchived ||
                  !writable.has(entry.environmentId),
                ),
              },
            })),
          ]}
          onPressAction={({ nativeEvent }) => {
            if (!sending)
              setDraft({
                ...draft,
                picked: nativeEvent.event === "auto" ? null : nativeEvent.event,
              });
          }}
        >
          <Pressable
            accessibilityRole="button"
            disabled={sending}
            accessibilityLabel={label ? gt`Send to ${{ name: label }}, change bot` : gt`Pick a bot`}
            className="min-h-[48px] min-w-0 shrink flex-row items-center gap-1 rounded-full bg-subtle px-3 py-2 active:opacity-70"
          >
            <Text
              numberOfLines={1}
              className={
                chosen
                  ? "min-w-0 shrink text-sm font-t3-medium text-foreground"
                  : "min-w-0 shrink text-sm text-foreground-muted"
              }
            >
              {label ?? (route.isPending ? gt`Finding a bot…` : gt`Pick a bot`)}
            </Text>
            <SymbolView
              name="chevron.down"
              size={12}
              tintColorClassName="accent-chevron"
              type="monochrome"
            />
          </Pressable>
        </Menu>
        {expanded ? (
          <ControlPill
            icon="arrow.up"
            accessibilityLabel={label ? gt`Send to ${{ name: label }}` : gt`Send`}
            variant="primary"
            disabled={!canSend}
            onPress={() => void send()}
          />
        ) : null}
      </View>
    </View>
  );
}

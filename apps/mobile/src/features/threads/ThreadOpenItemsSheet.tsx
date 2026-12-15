import { useAtom, useAtomValue } from "@effect/atom-react";
import { StackActions, type StaticScreenProps, useNavigation } from "@react-navigation/native";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { groupOpenItems, openItemReplyDraft } from "@t3tools/client-runtime/state/open-items";
import type { EnvironmentId, OpenItem, ThreadId } from "@t3tools/contracts";
import * as Haptics from "expo-haptics";
import { T, useGT, useMessages } from "gt-react-native";
import { useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import { ScreenStack } from "react-native-screens";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppBar } from "../../components/ui/AppBar";
import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { relativeTime } from "../../lib/time";
import { NativeHeader, NativeScreen } from "../../native/ThemedScreenStack";
import { nativeHeaderScrollEdgeEffects } from "../../native/StackHeader";
import { BotMarkdown } from "../bots/BotMarkdown";
import { useEnvironmentPresentation } from "../../state/presentation";
import { useThreadShell } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";

const HEADER_SCROLL_EDGE_EFFECTS = nativeHeaderScrollEdgeEffects(Platform.OS, Platform.Version);
const NO_ITEMS: ReadonlyArray<OpenItem> = [];

type OpenItemsTarget = {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly showResolved?: boolean;
  readonly focusItemId?: string;
};
type OpenItemAction =
  | { readonly type: "answer"; readonly answer: string }
  | { readonly type: "drop" }
  | { readonly type: "reopen" };

export function ThreadOpenItemsSheet({ route }: StaticScreenProps<OpenItemsTarget>) {
  const target = route.params;
  const gt = useGT();
  const { presentation } = useEnvironmentPresentation(target.environmentId);
  const connected = presentation?.connection.phase === "connected";
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const threadRef = useMemo(
    () => scopeThreadRef(target.environmentId, target.threadId),
    [target.environmentId, target.threadId],
  );
  const shell = useThreadShell(threadRef);
  const groups = useMemo(
    () => groupOpenItems(shell?.openItems ?? NO_ITEMS, target.focusItemId),
    [shell?.openItems, target.focusItemId],
  );
  const allowed = useAtomValue(
    serverEnvironment.answerOpenItem.permissionAtom(target.environmentId),
  );
  const canOperate = allowed && connected;
  const answer = useAtomCommand(serverEnvironment.answerOpenItem, "answer open item");
  const drop = useAtomCommand(serverEnvironment.dropOpenItem, "drop open item");
  const reopen = useAtomCommand(serverEnvironment.reopenOpenItem, "reopen open item");
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [showResolved, setShowResolved] = useState(target.showResolved ?? false);

  const act = async (item: OpenItem, action: OpenItemAction) => {
    if (busyRef.current || !canOperate) return false;
    busyRef.current = true;
    setBusyItemId(item.id);
    void Haptics.selectionAsync();
    const environmentId = target.environmentId;
    const input = { threadId: target.threadId, itemId: item.id };
    const result = await (
      action.type === "answer"
        ? answer({
            environmentId,
            input: { ...input, answer: action.answer, creationSource: "mobile" },
          })
        : action.type === "drop"
          ? drop({ environmentId, input: { ...input, creationSource: "mobile" } })
          : reopen({ environmentId, input: { ...input, creationSource: "mobile" } })
    ).finally(() => {
      busyRef.current = false;
      setBusyItemId(null);
    });
    if (result._tag === "Success" && action.type !== "reopen") setShowResolved(true);
    return result._tag === "Success";
  };

  const open =
    groups.open.length === 0 && !groups.resolved.length ? (
      <Text className="py-2 text-base text-foreground-muted">
        <T>No open items.</T>
      </Text>
    ) : (
      groups.open.map((item) => (
        <OpenItemCard
          key={item.id}
          item={item}
          environmentId={target.environmentId}
          onOpenThread={(threadId, environmentId) =>
            navigation.dispatch(
              StackActions.replace("Thread", {
                environmentId: environmentId ?? target.environmentId,
                threadId,
              }),
            )
          }
          disabled={!canOperate || busyItemId !== null}
          onAct={(action) => act(item, action)}
        />
      ))
    );
  const resolved =
    groups.resolved.length > 0 ? (
      <View className="gap-1">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showResolved }}
          onPress={() => setShowResolved((value) => !value)}
          className="min-h-[48px] flex-row items-center justify-between py-2 active:opacity-70"
        >
          <Text className="text-sm font-t3-medium text-foreground-muted">
            {gt`Resolved`} ({groups.resolved.length})
          </Text>
          <Text className="text-sm text-primary-text">{showResolved ? gt`Hide` : gt`Show`}</Text>
        </Pressable>
        {showResolved
          ? groups.resolved.map((item) => (
              <View key={item.id} className="flex-row items-center gap-3 py-2">
                <View className="min-w-0 flex-1">
                  <Text className="text-base text-foreground">{item.title}</Text>
                  <Text selectable className="text-sm text-foreground-muted">
                    {item.status === "answered"
                      ? item.answer
                        ? gt`Answered · ${{ answer: item.answer }}`
                        : gt`Answered`
                      : gt`Dropped`}
                  </Text>
                </View>
                <Button
                  label={gt`Reopen`}
                  accessibilityLabel={gt`Reopen ${{ title: item.title }}`}
                  tone="text"
                  disabled={!canOperate || busyItemId !== null}
                  onPress={() => void act(item, { type: "reopen" })}
                />
              </View>
            ))
          : null}
      </View>
    ) : null;
  const content = (
    <ScrollView
      automaticallyAdjustKeyboardInsets
      className="flex-1"
      keyboardShouldPersistTaps="handled"
      contentInsetAdjustmentBehavior={Platform.OS === "ios" ? "automatic" : "never"}
      contentContainerClassName="gap-4 px-5 pt-3"
      contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
    >
      {!canOperate ? (
        <Text accessibilityRole="alert" className="text-sm text-foreground-muted">
          {connected ? gt`Read only` : gt`Reconnect to respond.`}
        </Text>
      ) : null}
      {target.showResolved ? resolved : open}
      {target.showResolved ? open : resolved}
    </ScrollView>
  );

  if (Platform.OS === "ios") {
    return (
      <View collapsable={false} className="flex-1 bg-sheet">
        <ScreenStack style={{ flex: 1 }}>
          <NativeScreen
            activityState={2}
            enabled
            isNativeStack
            screenId="thread-open-items-sheet-native"
            scrollEdgeEffects={HEADER_SCROLL_EDGE_EFFECTS}
            className="flex-1 bg-sheet"
          >
            {content}
            <NativeHeader
              backgroundColor="rgba(0,0,0,0)"
              tintColorClassName="accent-foreground"
              hideBackButton
              hideShadow={false}
              title={gt`Open items`}
              titleColorClassName="accent-foreground"
              titleFontSize={18}
              titleFontWeight="800"
              translucent
            />
          </NativeScreen>
        </ScreenStack>
      </View>
    );
  }

  return (
    <View collapsable={false} className="flex-1 bg-sheet">
      <AppBar sheet title={gt`Open items`} onBack={() => navigation.goBack()} />
      {content}
    </View>
  );
}

function OpenItemCard(props: {
  readonly item: OpenItem;
  readonly environmentId: EnvironmentId;
  readonly onOpenThread: (threadId: ThreadId, environmentId?: EnvironmentId) => void;
  readonly disabled: boolean;
  readonly onAct: (action: OpenItemAction) => Promise<boolean>;
}) {
  const { item } = props;
  const gt = useGT();
  const resolve = useMessages();
  const [reply, setReply] = useAtom(openItemReplyDraft(props.environmentId, item));
  const send = async () => {
    const answer = reply.trim();
    if (answer.length === 0) return;
    if (await props.onAct({ type: "answer", answer })) setReply("");
  };
  return (
    <View className="gap-3 rounded-[20px] border-continuous bg-card p-4">
      <View className="flex-row items-baseline gap-2">
        <Text className="min-w-0 flex-1 text-base font-t3-medium text-foreground">
          {item.title}
        </Text>
        <Text className="text-xs text-foreground-muted">
          {relativeTime(item.updatedAt, undefined, resolve)}
        </Text>
      </View>
      {item.detail ? (
        <BotMarkdown
          text={item.detail}
          environmentId={props.environmentId}
          onOpenThread={props.onOpenThread}
        />
      ) : null}
      {item.options && item.options.length > 0 ? (
        <View className="flex-row flex-wrap gap-2">
          {item.options.map((option) => {
            const recommended = option === item.recommended;
            return (
              <Pressable
                key={option}
                accessibilityRole="button"
                accessibilityLabel={recommended ? gt`${{ option }}, recommended` : option}
                accessibilityState={{ disabled: props.disabled }}
                disabled={props.disabled}
                onPress={() => void props.onAct({ type: "answer", answer: option })}
                className={
                  recommended
                    ? "min-h-[48px] max-w-full justify-center rounded-full bg-primary px-4 active:opacity-70"
                    : "min-h-[48px] max-w-full justify-center rounded-full border border-border px-4 active:opacity-70"
                }
              >
                <Text
                  className={
                    recommended
                      ? "font-t3-medium text-primary-foreground"
                      : "font-t3-medium text-foreground"
                  }
                >
                  {recommended ? gt`${{ option }} · Recommended` : option}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {item.defaultOnSilence ? (
        <Text className="text-sm text-foreground-muted">
          {gt`Default if unanswered`} · {item.defaultOnSilence}
        </Text>
      ) : null}
      <TextInput
        accessibilityLabel={gt`Reply to ${{ title: item.title }}`}
        value={reply}
        readOnly={props.disabled}
        onChangeText={setReply}
        onSubmitEditing={() => void send()}
        returnKeyType="send"
        maxLength={2000}
        placeholder={gt`Reply…`}
        placeholderTextColorClassName="accent-foreground-muted"
        className="min-h-[48px] rounded-xl border border-border-subtle px-3 font-sans text-base text-foreground"
      />
      <View className="flex-row items-center justify-between">
        <Button
          label={gt`Drop`}
          accessibilityLabel={gt`Drop ${{ title: item.title }}`}
          tone="text"
          disabled={props.disabled}
          onPress={() => void props.onAct({ type: "drop" })}
        />
        <Button
          label={gt`Send`}
          accessibilityLabel={gt`Send reply to ${{ title: item.title }}`}
          tone="secondary"
          disabled={props.disabled || reply.trim().length === 0}
          onPress={() => void send()}
        />
      </View>
    </View>
  );
}

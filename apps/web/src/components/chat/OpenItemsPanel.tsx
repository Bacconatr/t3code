import { useAtom, useAtomValue } from "@effect/atom-react";
import { groupOpenItems, openItemReplyDraft } from "@t3tools/client-runtime/state/open-items";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { OpenItem, ScopedThreadRef } from "@t3tools/contracts";
import { useLocation } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { useRef, useState } from "react";

import { useNowMinute } from "~/hooks/useNowMinute";
import { useEnvironment } from "~/state/environments";
import { useThreadShell } from "~/state/entities";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import { formatRelativeTimeLabel } from "~/timestampFormat";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";
import { Textarea } from "../ui/textarea";
import { ScrollArea } from "../ui/scroll-area";

const NO_ITEMS: ReadonlyArray<OpenItem> = [];

type OpenItemAction =
  | { readonly type: "answer"; readonly answer: string }
  | { readonly type: "drop" }
  | { readonly type: "reopen" };

function useOpenItemAction(threadRef: ScopedThreadRef, item: OpenItem) {
  const gt = useGT();
  const options = { reportFailure: false } as const;
  const answer = useAtomCommand(serverEnvironment.answerOpenItem, options);
  const drop = useAtomCommand(serverEnvironment.dropOpenItem, options);
  const reopen = useAtomCommand(serverEnvironment.reopenOpenItem, options);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const run = async (action: OpenItemAction) => {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const target = {
      threadId: threadRef.threadId,
      itemId: item.id,
      creationSource: "web" as const,
    };
    const environmentId = threadRef.environmentId;
    const result = await (
      action.type === "answer"
        ? answer({
            environmentId,
            input: { ...target, answer: action.answer },
          })
        : action.type === "drop"
          ? drop({ environmentId, input: target })
          : reopen({ environmentId, input: target })
    ).finally(() => {
      inFlight.current = false;
      setBusy(false);
    });
    if (result._tag === "Success") return true;
    if (!isAtomCommandInterrupted(result)) {
      const failure = squashAtomCommandFailure(result);
      setError(
        failure instanceof Error ? failure.message : gt`The open item could not be changed.`,
      );
    }
    return false;
  };
  return { run, busy, error };
}

export function OpenItemsPanel({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const shell = useThreadShell(threadRef);
  const items = shell?.openItems ?? NO_ITEMS;
  const focusItemId = useLocation({ select: (location) => location.hash });
  const groups = groupOpenItems(items, focusItemId);
  const [showResolved, setShowResolved] = useState(false);
  return (
    <ScrollArea key={focusItemId} scrollFade className="h-full min-h-0">
      <div className="flex flex-col gap-3 p-3">
        {groups.open.length === 0 ? (
          <p className="px-1 py-2 text-muted-foreground text-sm">
            <T>No open items.</T>
          </p>
        ) : (
          <OpenItemRows threadRef={threadRef} items={groups.open} cwd={shell?.worktreePath} />
        )}
        {groups.resolved.length > 0 ? (
          <section className="flex flex-col gap-1">
            <CollapsibleSectionHeader
              expanded={showResolved}
              onClick={() => setShowResolved((value) => !value)}
              accessory={
                <span className="text-muted-foreground text-xs">{groups.resolved.length}</span>
              }
            >
              <T>Resolved</T>
            </CollapsibleSectionHeader>
            {showResolved ? <OpenItemRows threadRef={threadRef} items={groups.resolved} /> : null}
          </section>
        ) : null}
      </div>
    </ScrollArea>
  );
}

export function OpenItemRows({
  threadRef,
  items,
  cwd,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly items: readonly OpenItem[];
  readonly cwd?: string | null | undefined;
}) {
  const environment = useEnvironment(threadRef.environmentId);
  const canOperate = useAtomValue(
    serverEnvironment.answerOpenItem.permissionAtom(threadRef.environmentId),
  );
  const connected = environment?.connection.phase === "connected";
  const enabled = canOperate && connected;
  return (
    <>
      {items.map((item) =>
        item.status === "open" ? (
          <OpenItemCard
            key={item.id}
            threadRef={threadRef}
            item={item}
            cwd={cwd ?? undefined}
            canOperate={enabled}
          />
        ) : (
          <ResolvedOpenItemRow
            key={item.id}
            threadRef={threadRef}
            item={item}
            canOperate={enabled}
          />
        ),
      )}
      {items.length > 0 && !enabled ? (
        <p className="text-xs text-muted-foreground">
          {connected ? <T>Read only</T> : <T>Reconnect to respond.</T>}
        </p>
      ) : null}
    </>
  );
}

function OpenItemCard(props: {
  readonly threadRef: ScopedThreadRef;
  readonly item: OpenItem;
  readonly cwd: string | undefined;
  readonly canOperate: boolean;
}) {
  const { item } = props;
  const gt = useGT();
  const m = useMessages();
  const now = useNowMinute();
  const action = useOpenItemAction(props.threadRef, item);
  const [reply, setReply] = useAtom(openItemReplyDraft(props.threadRef.environmentId, item));
  const disabled = !props.canOperate || action.busy;
  const submit = async () => {
    const answer = reply.trim();
    if (disabled || !answer) return;
    if (await action.run({ type: "answer", answer })) setReply("");
  };
  return (
    <article
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/75 bg-card p-3.5"
      data-open-item={item.id}
    >
      <header className="flex min-w-0 items-baseline gap-2">
        <h3
          dir="auto"
          className="min-w-0 flex-1 text-sm font-semibold wrap-anywhere text-foreground"
        >
          {item.title}
        </h3>
        <time dateTime={item.updatedAt} className="shrink-0 text-xs text-muted-foreground">
          {formatRelativeTimeLabel(item.updatedAt, Date.parse(`${now}:00.000Z`), m)}
        </time>
      </header>
      {item.detail ? (
        <ChatMarkdown
          text={item.detail}
          cwd={props.cwd}
          threadRef={props.threadRef}
          className="text-sm wrap-anywhere text-muted-foreground"
        />
      ) : null}
      {item.defaultOnSilence ? (
        <p className="text-xs wrap-anywhere text-muted-foreground">
          <span className="font-medium">
            <T>Default if unanswered</T>
          </span>{" "}
          · <span dir="auto">{item.defaultOnSilence}</span>
        </p>
      ) : null}
      {item.options?.length ? (
        <div className="flex flex-wrap gap-1.5">
          {item.options.map((option) => {
            const recommended = option === item.recommended;
            return (
              <Button
                key={option}
                size="xs-multiline"
                variant={recommended ? "default" : "outline"}
                className="max-w-full"
                disabled={disabled}
                onClick={() => void action.run({ type: "answer", answer: option })}
              >
                <span dir="auto" className="min-w-0 wrap-anywhere">
                  {option}
                  {recommended ? <span className="opacity-80"> · {gt`Recommended`}</span> : null}
                </span>
              </Button>
            );
          })}
        </div>
      ) : null}
      <form
        className="flex min-w-0 flex-wrap items-end justify-end gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="min-w-0 flex-[1_0_9rem]">
          <Textarea
            rows={1}
            className="[&_textarea]:resize-none"
            dir="auto"
            size="sm"
            value={reply}
            placeholder={gt`Reply…`}
            aria-label={gt`Reply to ${{ title: item.title }}`}
            disabled={disabled}
            maxLength={2000}
            onChange={(event) => setReply(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submit();
              }
            }}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Button type="submit" size="sm" variant="secondary" disabled={disabled || !reply.trim()}>
            <T>Send</T>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost-muted"
            disabled={disabled}
            onClick={() => void action.run({ type: "drop" })}
          >
            <T>Drop</T>
          </Button>
        </div>
      </form>
      {action.error ? (
        <p role="alert" className="text-xs wrap-anywhere text-destructive-foreground">
          {action.error}
        </p>
      ) : null}
    </article>
  );
}

function ResolvedOpenItemRow(props: {
  readonly threadRef: ScopedThreadRef;
  readonly item: OpenItem;
  readonly canOperate: boolean;
}) {
  const { item } = props;
  const action = useOpenItemAction(props.threadRef, item);
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-lg px-2 py-1.5">
      <div className="min-w-0 flex-1 space-y-1 wrap-anywhere">
        <p dir="auto" className="text-sm">
          {item.title}
        </p>
        <p className="text-xs text-muted-foreground">
          {item.status === "answered" ? <T>Answered</T> : <T>Dropped</T>}
        </p>
        {item.answer ? (
          <p dir="auto" className="whitespace-pre-wrap text-sm">
            {item.answer}
          </p>
        ) : null}
        {action.error ? (
          <p role="alert" className="text-xs text-destructive-foreground">
            {action.error}
          </p>
        ) : null}
      </div>
      <Button
        size="xs"
        variant="outline"
        disabled={!props.canOperate || action.busy}
        onClick={() => void action.run({ type: "reopen" })}
      >
        <T>Reopen</T>
      </Button>
    </div>
  );
}

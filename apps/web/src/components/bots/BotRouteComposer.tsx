import { useAtom } from "@effect/atom-react";
import {
  BOT_ROUTE_DEBOUNCE_MS,
  EMPTY_BOT_MESSAGE,
  botMessageDraft,
  botMessageRecipient,
  botRouteKey,
  botRouteRequest,
} from "@t3tools/client-runtime/state/bot-conversation";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { ArrowUpIcon, ChevronDownIcon, RouteIcon } from "lucide-react";
import { useState } from "react";

import { newMessageId } from "../../lib/utils";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { useEnvironments } from "../../state/environments";
import { useDebouncedValue } from "../../state/queries";
import { useEnvironmentQuery } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { useEnvironmentsWithScope } from "../../state/session";
import { environmentThreadShells, threadEnvironment } from "../../state/threads";
import { useOrchestrationCommand } from "../../state/use-orchestration-command";
import { Button } from "../ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "../ui/menu";
import { Textarea } from "../ui/textarea";
import { BotAvatar } from "./BotAvatar";
import { useBotsData } from "./BotsDataProvider";

export function BotRouteComposer() {
  const gt = useGT();
  const { bots } = useBotsData();
  const { environments } = useEnvironments();
  const writable = useEnvironmentsWithScope(environments, AuthOrchestrationOperateScope);
  const connected = new Set(
    environments
      .filter((env) => env.connection.phase === "connected")
      .map((env) => env.environmentId),
  );
  const multiple = new Set(bots.map((entry) => entry.environmentId)).size > 1;
  const label = (entry: (typeof bots)[number]) =>
    multiple
      ? `${entry.bot.name} · ${environments.find((env) => env.environmentId === entry.environmentId)?.label ?? entry.environmentId}`
      : entry.bot.name;
  const navigate = useNavigate();
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const draftAtom = botMessageDraft(bots);
  const [draft, setDraft] = useAtom(draftAtom);
  const { text, picked, sending } = draft;
  const [error, setError] = useState<string | null>(null);
  const request = botRouteRequest(
    bots,
    picked,
    text,
    useDebouncedValue(text, BOT_ROUTE_DEBOUNCE_MS),
  );
  const route = useEnvironmentQuery(
    request && writable.has(request.environmentId) && connected.has(request.environmentId)
      ? serverEnvironment.bots.route(request)
      : null,
  );
  const chosen = botMessageRecipient(
    bots,
    picked,
    request,
    route.isSuccess && !route.isPending ? route.data : null,
  );
  const message = text.trim();
  const targetIssue = chosen
    ? !connected.has(chosen.environmentId)
      ? gt`Reconnect to send this message.`
      : !writable.has(chosen.environmentId)
        ? gt`Read only`
        : null
    : picked !== null
      ? gt`This bot is unavailable. Pick another bot.`
      : null;
  const canSend = chosen !== null && !targetIssue && message.length > 0 && !sending;

  const send = async () => {
    if (!chosen || !canSend || appAtomRegistry.get(draftAtom) !== draft) return;
    const { environmentId, bot } = chosen;
    const shell = appAtomRegistry
      .get(environmentThreadShells.environmentThreadIndexAtom(environmentId))
      .get(bot.homeThreadId);
    if (!shell || shell.archivedAt) {
      setError(gt`Open the bot to check its home thread.`);
      return;
    }
    setDraft({ ...draft, sending: true });
    setError(null);
    const result = await startTurn({
      environmentId,
      input: {
        threadId: bot.homeThreadId,
        message: { messageId: newMessageId(), role: "user", text: message, attachments: [] },
        runtimeMode: shell.runtimeMode,
        interactionMode: shell.interactionMode,
        dispatchMode: "queue",
      },
    });
    if (result._tag === "Failure") {
      setDraft(draft);
      if (!isAtomCommandInterrupted(result)) {
        const failure = squashAtomCommandFailure(result);
        setError(failure instanceof Error ? failure.message : gt`Could not send`);
      }
      return;
    }
    setDraft(EMPTY_BOT_MESSAGE);
    void navigate({ to: "/bots", search: { env: environmentId, bot: bot.id } });
  };

  return (
    <form
      className="flex min-w-0 flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <div className="flex min-w-0 flex-col gap-1 rounded-xl border border-input bg-card p-2 text-base sm:text-sm shadow-xs focus-within:border-ring focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring/20">
        <Textarea
          unstyled
          rows={2}
          dir="auto"
          aria-label={gt`Message a bot`}
          placeholder={gt`What do you need?`}
          value={text}
          disabled={sending}
          maxLength={8_000}
          className="flex [&_textarea]:resize-none"
          onChange={(event) => {
            setDraft({ ...draft, text: event.target.value });
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }}
        />
        <div className="flex min-w-0 items-center justify-between gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button size="sm" variant="ghost" disabled={sending} />}
              className="min-w-0 max-w-full"
              aria-label={
                chosen ? gt`Send to ${{ name: label(chosen) }}, change bot` : gt`Pick a bot`
              }
            >
              {chosen ? (
                picked === null && bots.length > 1 ? (
                  <RouteIcon />
                ) : (
                  <BotAvatar name={chosen.bot.name} size="xs" />
                )
              ) : null}
              <span className="truncate">
                {chosen ? label(chosen) : route.isPending ? gt`Finding a bot…` : gt`Pick a bot`}
              </span>
              <ChevronDownIcon className="size-3.5 shrink-0 opacity-70" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuRadioGroup
                value={picked ?? ""}
                onValueChange={(value) => {
                  setDraft({ ...draft, picked: value || null });
                  setError(null);
                }}
              >
                {!multiple && bots.length > 1 ? (
                  <DropdownMenuRadioItem value="" closeOnClick>
                    <RouteIcon />
                    {gt`Automatic`}
                  </DropdownMenuRadioItem>
                ) : null}
                {bots.map((entry) => (
                  <DropdownMenuRadioItem
                    key={botRouteKey(entry)}
                    value={botRouteKey(entry)}
                    disabled={
                      entry.bot.homeThreadMissing ||
                      entry.bot.homeThreadArchived ||
                      !writable.has(entry.environmentId) ||
                      !connected.has(entry.environmentId)
                    }
                    closeOnClick
                  >
                    <BotAvatar name={entry.bot.name} size="sm" />
                    <span className="truncate">{label(entry)}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="submit"
            size="icon-sm"
            disabled={!canSend}
            aria-label={chosen ? gt`Send to ${{ name: label(chosen) }}` : gt`Send`}
          >
            <ArrowUpIcon />
          </Button>
        </div>
      </div>
      {error || targetIssue ? (
        <p role="alert" className="text-xs wrap-anywhere text-destructive-foreground">
          {error ?? targetIssue}
        </p>
      ) : null}
    </form>
  );
}

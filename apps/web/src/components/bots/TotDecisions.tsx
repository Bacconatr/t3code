import { useAtomValue } from "@effect/atom-react";
import { groupOpenItems } from "@t3tools/client-runtime/state/open-items";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import type { OpenItem, ScopedThreadRef } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useRef, useState } from "react";

import { useThreadShell } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";

const NO_ITEMS: ReadonlyArray<OpenItem> = [];

/** What the tot needs the owner to decide, as the last thing in its chat. */
export function TotDecisions({ threadRef }: { readonly threadRef: ScopedThreadRef }) {
  const items = useThreadShell(threadRef)?.openItems ?? NO_ITEMS;
  const open = groupOpenItems(items).open;
  return open.length === 0 ? null : (
    <div className="flex flex-col gap-2 px-1 pb-4">
      {open.map((item) => (
        <Decision key={item.id} threadRef={threadRef} item={item} />
      ))}
    </div>
  );
}

/** Answers the item, or drops it when the answer is null. */
function useDecisionAction(threadRef: ScopedThreadRef, item: OpenItem) {
  const gt = useGT();
  const answer = useAtomCommand(serverEnvironment.answerOpenItem, { reportFailure: false });
  const drop = useAtomCommand(serverEnvironment.dropOpenItem, { reportFailure: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const run = async (choice: string | null) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    const { environmentId, threadId } = threadRef;
    const target = { threadId, itemId: item.id };
    const result = await (
      choice === null
        ? drop({ environmentId, input: target })
        : answer({ environmentId, input: { ...target, answer: choice, creationSource: "web" } })
    ).finally(() => {
      inFlight.current = false;
      setBusy(false);
    });
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    const failure = squashAtomCommandFailure(result);
    setError(failure instanceof Error ? failure.message : gt`Your answer didn't go through.`);
  };
  return { run, busy, error };
}

function Decision(props: { readonly threadRef: ScopedThreadRef; readonly item: OpenItem }) {
  const { item, threadRef } = props;
  const gt = useGT();
  const action = useDecisionAction(threadRef, item);
  const canOperate = useAtomValue(
    serverEnvironment.answerOpenItem.permissionAtom(threadRef.environmentId),
  );
  const disabled = !canOperate || action.busy;
  return (
    <article
      className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card"
      data-open-item={item.id}
    >
      <div className="flex flex-col gap-1 px-4 pt-3 pb-2">
        <h3 className="font-medium text-foreground text-sm">{item.title}</h3>
        {item.detail ? (
          <ChatMarkdown
            text={item.detail}
            cwd={undefined}
            threadRef={threadRef}
            className="text-muted-foreground text-sm"
          />
        ) : null}
      </div>
      {item.options?.map((option, index) => (
        <button
          key={option}
          type="button"
          disabled={disabled}
          className="flex min-h-11 w-full items-center gap-3 border-border/60 border-t px-4 py-2 text-left text-sm hover:bg-accent/60 disabled:opacity-60"
          onClick={() => void action.run(option)}
        >
          <span
            aria-hidden
            className="flex size-6 shrink-0 items-center justify-center rounded-md bg-accent text-muted-foreground text-xs"
          >
            {String.fromCharCode(65 + index)}
          </span>
          <span className="min-w-0 flex-1 text-foreground">{option}</span>
          {option === item.recommended ? (
            <span className="shrink-0 text-primary text-xs">{gt`Suggested`}</span>
          ) : null}
        </button>
      ))}
      <div className="flex items-center gap-2 border-border/60 border-t py-1.5 pr-2 pl-4">
        <p className="min-w-0 flex-1 text-muted-foreground text-xs">
          {item.defaultOnSilence
            ? gt`If you don't answer: ${{ fallback: item.defaultOnSilence }}`
            : gt`Or answer in your own words below.`}
        </p>
        <Button
          size="xs"
          variant="ghost-muted"
          disabled={disabled}
          onClick={() => void action.run(null)}
        >
          {gt`Dismiss`}
        </Button>
      </div>
      {action.error ? (
        <p className="px-4 pb-2 text-destructive-foreground text-xs">{action.error}</p>
      ) : null}
    </article>
  );
}

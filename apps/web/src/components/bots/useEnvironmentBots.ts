import { useAtomValue } from "@effect/atom-react";
import { minuteTick } from "@t3tools/client-runtime/clock";
import {
  botNeedsYou,
  mainViewEntries,
  mainViewInbox,
} from "@t3tools/client-runtime/state/bot-conversation";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useMessages } from "gt-react";

import { useNowMinute } from "../../hooks/useNowMinute";
import { appAtomRegistry } from "../../rpc/atomRegistry";
import { environmentSummaries } from "../../state/presentation";
import { formatEnvironmentQueryError } from "../../state/query";
import { serverEnvironment } from "../../state/server";
import { environmentThreadShells } from "../../state/threads";
import { retainEnvironmentBotQueries } from "./environmentBots.logic";

const environmentBotsAtom = Atom.make((get) => {
  const current = get(environmentSummaries.environmentIdsAtom).map((environmentId) => {
    const atom = serverEnvironment.bots.list({ environmentId, input: {} });
    const result = get(atom);
    return {
      environmentId,
      supported:
        get(serverEnvironment.configValueAtom(environmentId))?.environment.capabilities.bots ===
        true,
      data: Option.getOrNull(AsyncResult.value(result)),
      error: result._tag === "Failure" ? result.cause : null,
      isLoading: result._tag === "Initial" || result.waiting,
      refresh: () => appAtomRegistry.refresh(atom),
    };
  });
  const previous = Option.getOrNull(
    get.self<{ readonly queries: ReadonlyArray<(typeof current)[number]> }>(),
  );
  const queries = retainEnvironmentBotQueries(current, previous?.queries ?? []);
  return {
    queries,
    bots: queries.flatMap(
      ({ environmentId, data, refresh }) =>
        data?.bots.map((bot) => ({ environmentId, bot, refresh })) ?? [],
    ),
  };
}).pipe(Atom.keepAlive);

const visibleBotsAtom = Atom.make((get) => {
  const { bots } = get(environmentBotsAtom);
  const hidden = get(environmentThreadShells.hiddenThreadKeysAtom);
  return hidden.size === 0
    ? bots
    : bots.filter(
        ({ environmentId, bot }) =>
          !hidden.has(threadKey({ environmentId, threadId: bot.homeThreadId })),
      );
});

const mainViewEntriesAtom = Atom.make((get) =>
  mainViewEntries({
    bots: get(visibleBotsAtom),
    threads: get(environmentThreadShells.quietThreadShellsAtom),
  }),
);

const requestEntriesAtom = Atom.make((get) =>
  mainViewEntries({
    bots: get(visibleBotsAtom),
    threads: get(environmentThreadShells.quietThreadShellsAtom).filter(botNeedsYou),
  }),
);

const inboxAtom = Atom.make((get) => {
  get.addFinalizer(minuteTick.subscribe(() => get.refreshSelf()));
  const entries = get(mainViewEntriesAtom);
  return {
    entries,
    ...mainViewInbox(
      entries,
      get(environmentThreadShells.quietThreadShellsAtom),
      `${minuteTick.getSnapshot()}:00.000Z`,
    ),
  };
});

export function useBotsInbox() {
  return useAtomValue(inboxAtom);
}

export function useBotsNeedsYouCount() {
  const now = `${useNowMinute()}:00.000Z`;
  return mainViewInbox(useAtomValue(requestEntriesAtom), [], now)["needs-you"].length;
}

export function useEnvironmentBots() {
  const state = useAtomValue(environmentBotsAtom);
  const resolve = useMessages();
  return {
    bots: useAtomValue(visibleBotsAtom),
    queries: state.queries.map((query) => ({
      ...query,
      error: query.error === null ? null : formatEnvironmentQueryError(query.error, resolve),
    })),
  };
}

export function refreshEnvironmentBots() {
  for (const query of appAtomRegistry.get(environmentBotsAtom).queries) {
    if (!query.isLoading) query.refresh();
  }
}

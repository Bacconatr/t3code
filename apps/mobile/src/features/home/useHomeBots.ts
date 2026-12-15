import { useAtomValue } from "@effect/atom-react";
import { useFocusEffect } from "@react-navigation/native";
import { threadKey } from "@t3tools/client-runtime/state/entities";
import type { EnvironmentId } from "@t3tools/contracts";
import { useMessages } from "gt-react-native";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useCallback, useMemo } from "react";
import { AppState } from "react-native";

import { formatEnvironmentQueryError } from "../../state/query";
import { appAtomRegistry } from "../../state/atom-registry";
import { serverEnvironment } from "../../state/server";
import { environmentThreadShells } from "../../state/threads";
import { homeBotsState } from "./homeBots.logic";

export function useHomeBots(environmentIds: ReadonlyArray<EnvironmentId>) {
  const resolve = useMessages();
  const queries = useMemo(
    () =>
      environmentIds.map((environmentId) => {
        const atom = serverEnvironment.bots.list({ environmentId, input: {} });
        return { environmentId, atom, refresh: () => appAtomRegistry.refresh(atom) };
      }),
    [environmentIds],
  );
  const botsAtom = useMemo(
    () =>
      Atom.make((get) =>
        homeBotsState(
          queries.map(({ environmentId, atom, refresh }) => {
            const result = get(atom);
            return {
              environmentId,
              data: Option.getOrNull(AsyncResult.value(result)),
              error:
                result._tag === "Failure"
                  ? formatEnvironmentQueryError(result.cause, resolve)
                  : null,
              refresh,
            };
          }),
        ),
      ).pipe(Atom.withLabel("mobile:home-bots")),
    [queries, resolve],
  );
  useFocusEffect(
    useCallback(() => {
      const refresh = () => queries.forEach((query) => query.refresh());
      refresh();
      const subscription = AppState.addEventListener("change", (state) => {
        if (state === "active") refresh();
      });
      return () => subscription.remove();
    }, [queries]),
  );
  const state = useAtomValue(botsAtom);
  const hidden = useAtomValue(environmentThreadShells.hiddenThreadKeysAtom);
  return hidden.size === 0
    ? state
    : {
        ...state,
        bots: state.bots.filter(
          ({ environmentId, bot }) =>
            !hidden.has(threadKey({ environmentId, threadId: bot.homeThreadId })),
        ),
      };
}

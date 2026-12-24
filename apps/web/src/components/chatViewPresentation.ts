import type { RunId } from "@t3tools/contracts";
import type { ReactNode } from "react";

import type { TimelineEntry } from "../session-logic";

export interface ChatViewPresentation {
  readonly header: ReactNode;
  readonly timelineEntries: (entries: ReadonlyArray<TimelineEntry>) => ReadonlyArray<TimelineEntry>;
  readonly workingLabel: string | null;
  readonly queuedRunIds: ReadonlySet<RunId>;
  /** Drawn at the end of the chat. It shows the open items, so their side panel stays shut. */
  readonly footer?: ReactNode;
  readonly composerPlaceholder?: string;
  /** Leaves out the project controls: the details card and the terminal. */
  readonly hidesProjectControls?: boolean;
}

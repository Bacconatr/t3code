import { cn } from "../../lib/utils";
import "./tots.css";

/** What a tot's face shows. It is the only status mark in the list and the chat header. */
export type TotMood = "idle" | "working" | "needs-you" | "failed" | "paused";

export function totMood(input: {
  readonly status: string;
  readonly needsYou: boolean;
  readonly paused: boolean;
}): TotMood {
  if (input.status === "working") return "working";
  if (input.needsYou || input.status.startsWith("needs-")) return "needs-you";
  if (input.status === "failed" || input.status === "missing") return "failed";
  return input.paused ? "paused" : "idle";
}

// Interstellar's robots are plain slabs, so the tots named after them are too.
const SLABS = new Set(["tars", "case", "kipp"]);
const BODIES = [
  <path key="dome" d="M6 34V19a14 14 0 0 1 28 0v15a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3Z" />,
  <rect key="cube" x="4" y="5" width="32" height="31" rx="9" />,
  <path
    key="hex"
    d="M17 4.7a6 6 0 0 1 6 0l9 5.2a6 6 0 0 1 3 5.2v9.8a6 6 0 0 1-3 5.2l-9 5.2a6 6 0 0 1-6 0l-9-5.2a6 6 0 0 1-3-5.2v-9.8a6 6 0 0 1 3-5.2Z"
  />,
  <rect key="puck" x="2" y="9" width="36" height="24" rx="12" />,
];

/** A block with a lit visor. The body and colour say which tot, the eyes say what it is doing. */
export function BotAvatar({
  name,
  size = "default",
  mood = "idle",
}: {
  readonly name: string;
  readonly size?: keyof typeof avatarSizes;
  readonly mood?: TotMood;
}) {
  const hash = [...name].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 9973, 7);
  const slab = SLABS.has(name.trim().toLowerCase());
  return (
    <svg
      aria-hidden
      viewBox="0 0 40 40"
      data-tot-face
      className={cn("shrink-0", avatarSizes[size])}
      data-mood={mood}
      style={{ color: slab ? "hsl(215 12% 58%)" : `hsl(${hash % 360} 62% 58%)` }}
    >
      <g data-tot-body>
        <g fill="currentColor">
          {slab ? <rect x="8" y="2" width="24" height="36" rx="4" /> : BODIES[hash % BODIES.length]}
        </g>
        {slab ? (
          <path d="M14 21v17M20 21v17M26 21v17" className="stroke-black" strokeOpacity=".35" />
        ) : null}
        <rect x="11" y="10" width="18" height="10" rx="3" className="fill-black" />
        <g data-tot-eyes>
          <rect x="15" y="13" width="3" height="4" rx="1.2" />
          <rect x="22" y="13" width="3" height="4" rx="1.2" />
        </g>
      </g>
    </svg>
  );
}
const avatarSizes = {
  lg: "size-11",
  default: "size-9",
  sm: "size-6",
  xs: "size-4",
};

import type { ThrowOutcome } from "../lib/api";

interface JiaobeiVisualProps {
  outcome: ThrowOutcome | null;
  isThrowing: boolean;
}

type BlockFace = "flat" | "rounded";

function MoonBlock({
  face,
  side,
  isThrowing,
}: {
  face: BlockFace;
  side: "left" | "right";
  isThrowing: boolean;
}) {
  const isFlat = face === "flat";
  const animClass = isThrowing ? (side === "left" ? "animate-toss-left" : "animate-toss-right") : "";

  return (
    <div className={`flex flex-col items-center gap-2 transition-transform ${animClass}`}>
      <svg
        viewBox="0 0 140 90"
        className="h-24 w-36 drop-shadow-[0_10px_12px_rgba(44,24,16,0.28)] sm:h-28 sm:w-40"
        aria-label={isFlat ? "平面朝上" : "凸面朝上"}
      >
        <defs>
          <linearGradient id={`wood-${side}-${face}`} x1="0%" y1="0%" x2="100%" y2="100%">
            {isFlat ? (
              <>
                <stop offset="0%" stopColor="#E6B88A" />
                <stop offset="55%" stopColor="#D19A66" />
                <stop offset="100%" stopColor="#B87D4B" />
              </>
            ) : (
              <>
                <stop offset="0%" stopColor="#C92A2A" />
                <stop offset="50%" stopColor="#9E1B1B" />
                <stop offset="100%" stopColor="#5C0B0B" />
              </>
            )}
          </linearGradient>
        </defs>

        {/* Crescent moon block shape */}
        <path
          d="M 16 62 C 32 14, 108 14, 124 62 C 100 44, 40 44, 16 62 Z"
          fill={`url(#wood-${side}-${face})`}
          stroke={isFlat ? "#8C5832" : "#3E0606"}
          strokeWidth="3"
          strokeLinejoin="round"
        />

        {/* Wood grain / highlight depending on flat vs rounded face */}
        {isFlat ? (
          <path
            d="M 35 45 C 55 32, 85 32, 105 45"
            fill="none"
            stroke="#9C663B"
            strokeWidth="1.6"
            strokeDasharray="6 4"
            opacity="0.7"
          />
        ) : (
          <path
            d="M 34 40 C 56 20, 84 20, 106 40"
            fill="none"
            stroke="#F4A261"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.45"
          />
        )}
      </svg>
      <span
        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold tracking-wide ${
          isFlat
            ? "bg-amber-100 text-amber-900 border border-amber-300"
            : "bg-red-900 text-amber-100 border border-red-950"
        }`}
      >
        {isFlat ? "陽面（平）" : "陰面（凸）"}
      </span>
    </div>
  );
}

export function JiaobeiVisual({ outcome, isThrowing }: JiaobeiVisualProps) {
  let leftFace: BlockFace = "flat";
  let rightFace: BlockFace = "rounded";

  if (outcome === "xiaojiao") {
    leftFace = "flat";
    rightFace = "flat";
  } else if (outcome === "yinjiao") {
    leftFace = "rounded";
    rightFace = "rounded";
  }

  return (
    <div className="relative flex min-h-[168px] items-center justify-center gap-6 rounded-2xl border-2 border-amber-300/80 bg-gradient-to-b from-amber-50/90 to-orange-100/70 px-6 py-6 shadow-inner">
      <MoonBlock face={leftFace} side="left" isThrowing={isThrowing} />
      <MoonBlock face={rightFace} side="right" isThrowing={isThrowing} />
    </div>
  );
}

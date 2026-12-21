import { cn } from "@/lib/utils";

/**
 * The audience score as a dial. Inside a hovered `.group` it draws itself again.
 * With `labelled`, the words "Audience score" sit beside it so the number explains itself.
 */
export function RatingRing({
  rating,
  size = 44,
  className,
  labelled = false,
}: {
  /** Out of five. */
  rating: number;
  size?: number;
  className?: string;
  labelled?: boolean;
}) {
  const score = Math.round((rating / 5) * 100);
  const radius = 18;
  const length = 2 * Math.PI * radius;
  const dial = (
    <span
      role="img"
      aria-label={`Audience score ${score} out of 100`}
      title={`Audience score ${score}`}
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full bg-[#07133D] text-white shadow-[0_6px_18px_-4px_rgb(2_5_18/0.8)]",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg aria-hidden viewBox="0 0 44 44" className="absolute inset-0 size-full -rotate-90">
        <circle cx="22" cy="22" r={radius} fill="none" stroke="rgb(34 169 210 / 0.25)" strokeWidth="3" />
        <circle
          cx="22"
          cy="22"
          r={radius}
          fill="none"
          stroke="#22A9D2"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={length}
          className="nx-dial"
          style={{ "--dial-empty": length, strokeDashoffset: length * (1 - score / 100) } as React.CSSProperties}
        />
      </svg>
      <span aria-hidden className="relative font-bold nx-tnum" style={{ fontSize: size * 0.31 }}>
        {score}
      </span>
    </span>
  );
  if (!labelled) return dial;
  return (
    <span className="inline-flex items-center gap-2">
      <span aria-hidden>Audience score</span>
      {dial}
    </span>
  );
}

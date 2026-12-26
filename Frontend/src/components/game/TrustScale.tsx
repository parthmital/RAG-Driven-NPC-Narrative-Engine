import { signed } from "@/lib/trust";
import { cn } from "@/lib/utils";
import type { TrustThreshold } from "@/types/game";

const MIN = -100;
const MAX = 100;
const toPercent = (value: number) =>
	((Math.min(MAX, Math.max(MIN, value)) - MIN) / (MAX - MIN)) * 100;

/** Trust growing out from neutral: lapis towards trust, crimson towards distrust. */
export function TrustBar({
	trust,
	thresholds = [],
	className,
}: {
	trust: number;
	thresholds?: TrustThreshold[];
	className?: string;
}) {
	const position = toPercent(trust);
	return (
		<span
			aria-hidden
			className={cn("relative block h-1 w-full bg-line", className)}
		>
			<span
				className={cn(
					"absolute inset-y-0 w-full transition-transform duration-500 ease-out",
					trust >= 0
						? "left-1/2 origin-left bg-arcane"
						: "right-1/2 origin-right bg-ember",
				)}
				style={{ transform: `scaleX(${Math.abs(position - 50) / 100})` }}
			/>
			{thresholds.map((t) => (
				<span
					key={t.value}
					className={cn(
						"absolute -inset-y-1 w-px",
						t.unlocked ? "bg-gilt" : "bg-faint/60",
					)}
					style={{ left: `${toPercent(t.value)}%` }}
				/>
			))}
			<span className="absolute -inset-y-1 left-1/2 w-px bg-faint" />
			<span
				className={cn(
					"absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-ground transition-[left] duration-500 ease-out",
					trust >= 0 ? "bg-arcane" : "bg-ember",
				)}
				style={{ left: `${position}%` }}
			/>
		</span>
	);
}

/** The full scale, with each relationship step named. */
export function TrustScale({
	name,
	trust,
	thresholds,
}: {
	name: string;
	trust: number;
	thresholds: TrustThreshold[];
}) {
	return (
		<div>
			<div
				role="meter"
				aria-label={`${name}’s trust in you`}
				aria-valuemin={MIN}
				aria-valuemax={MAX}
				aria-valuenow={trust}
				aria-valuetext={signed(trust)}
			>
				<TrustBar trust={trust} thresholds={thresholds} className="h-1.5" />
			</div>
			<ul className="relative mt-4 h-10 text-label">
				{thresholds.map((t) => (
					<li
						key={t.value}
						className={cn(
							"absolute -translate-x-1/2 text-center",
							t.unlocked ? "text-gilt" : "text-faint",
						)}
						style={{ left: `${toPercent(t.value)}%` }}
					>
						<span className="block">{t.label}</span>
						<span className="block tabular-nums">{signed(t.value)}</span>
					</li>
				))}
			</ul>
		</div>
	);
}

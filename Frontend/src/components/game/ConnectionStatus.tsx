import { Tooltip } from "@/components/ui/Tooltip";
import { useGameStore } from "@/stores/gameStore";
import { cn } from "@/lib/utils";

/** Whether live updates arrive. Turns still work without them. */
export function ConnectionStatus({ compact = false }: { compact?: boolean }) {
	const isConnected = useGameStore((s) => s.isConnected);
	const label = isConnected ? "Live updates on" : "Live updates off";
	const dot = (
		<span
			aria-hidden
			className={cn(
				"size-2.5 rotate-45",
				isConnected ? "bg-arcane" : "animate-thinking bg-ember",
			)}
		/>
	);
	if (!compact) {
		return (
			<span className="flex items-center gap-2.5 text-label text-muted">
				{dot}
				{label}
			</span>
		);
	}
	return (
		<Tooltip label={label} side="nav">
			<span
				tabIndex={0}
				role="status"
				aria-label={label}
				className="inline-flex size-11 items-center justify-center"
			>
				{dot}
			</span>
		</Tooltip>
	);
}

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { GAME_TITLE } from "@/config/constants";
import { useGameStore } from "@/stores/gameStore";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSavedSessions } from "@/hooks/useSavedSessions";
import { Ornament } from "@/components/ui/Ornament";
import { cn } from "@/lib/utils";
import { formatRelativeTime, splitPlaceName } from "@/lib/format";
import { errorMessage } from "@/stores/mappers";

/** One line of the title menu. The primary one stays lit. */
function TitleItem({
	label,
	detail,
	primary = false,
	busy = false,
	disabled = false,
	onClick,
}: {
	label: string;
	detail?: string;
	primary?: boolean;
	busy?: boolean;
	disabled?: boolean;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			disabled={disabled || busy}
			aria-busy={busy || undefined}
			onClick={onClick}
			className={cn(
				"flex min-h-14 items-center gap-4 border-b py-2 pl-4 text-left transition-colors duration-150 disabled:cursor-not-allowed disabled:text-faint",
				primary
					? "border-gilt bg-gilt/15 text-gilt"
					: "text-text hover:bg-raised",
			)}
		>
			{busy ? (
				<Loader2 aria-hidden className="size-4 animate-spin" />
			) : (
				<span
					aria-hidden
					className={cn(
						"mx-1 size-2 rotate-45 border border-current",
						primary && "bg-current",
					)}
				/>
			)}
			<span className="flex flex-col">
				<span className="font-display text-title font-semibold tracking-wide">
					{label}
				</span>
				{detail && <span className="text-label text-muted">{detail}</span>}
			</span>
		</button>
	);
}

export default function MainMenu() {
	usePageTitle();
	const navigate = useNavigate();
	const sessionId = useGameStore((s) => s.sessionId);
	const playerName = useGameStore((s) => s.playerName);
	const locationName = useGameStore((s) => s.currentLocationName);
	const turn = useGameStore((s) => s.turn);
	const metadata = useGameStore((s) => s.metadata);
	const loadGame = useGameStore((s) => s.loadGame);
	const { saves, isLoading, failed } = useSavedSessions();
	const [isContinuing, setIsContinuing] = useState(false);

	const latest = saves[0];

	const continueLatest = async () => {
		setIsContinuing(true);
		try {
			await loadGame(latest.session_id);
			navigate("/game");
		} catch (error) {
			toast.error("Couldn’t continue", {
				description: errorMessage(error, "The save could not be loaded."),
			});
			setIsContinuing(false);
		}
	};

	const resume = sessionId
		? {
				label: "Resume",
				detail: `${playerName} · ${splitPlaceName(locationName).place} · turn ${turn}`,
				action: () => navigate("/game"),
			}
		: latest
			? {
					label: "Continue",
					detail: `${latest.player_name} · ${splitPlaceName(latest.location_name).place} · ${formatRelativeTime(latest.created_at)}`,
					action: continueLatest,
				}
			: null;

	return (
		<main className="scroll-area h-dvh animate-fade">
			<div className="mx-auto flex min-h-full max-w-lg flex-col justify-center gap-8 px-6 py-10">
				<div className="flex flex-col gap-5">
					<img src="/favicon.png" alt="" className="-ml-3 size-20 self-start" />
					<h1 className="text-hero text-gilt sm:text-colossal">
						{metadata?.title ?? GAME_TITLE}
					</h1>
					<Ornament />
					<p className="font-read text-read text-muted">
						{metadata?.description ??
							"A dark fantasy text adventure where every character remembers you."}
					</p>
				</div>

				<div className="flex flex-col">
					{resume && (
						<TitleItem
							primary
							label={resume.label}
							detail={resume.detail}
							busy={isContinuing}
							onClick={resume.action}
						/>
					)}
					<TitleItem
						primary={!resume}
						label="New game"
						disabled={isLoading}
						onClick={() => navigate("/new-game")}
					/>
					{saves.length > 0 && (
						<TitleItem label="Load game" onClick={() => navigate("/session")} />
					)}
					{failed && (
						<p role="alert" className="mt-3 text-body text-ember">
							Saved games couldn’t be read. New game still works.
						</p>
					)}
				</div>
			</div>
		</main>
	);
}

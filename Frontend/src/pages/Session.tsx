import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { FolderOpen, Loader2 } from "lucide-react";
import { useGameStore } from "@/stores/gameStore";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useSavedSessions } from "@/hooks/useSavedSessions";
import { errorMessage } from "@/stores/mappers";
import { formatRelativeTime, splitPlaceName } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { SplitPage } from "@/components/layout/SplitPage";
import { EmptyState } from "@/components/ui/EmptyState";

/** Saved games, newest first. Reachable from the title screen and the game menu. */
export default function SessionPage() {
	usePageTitle("Load game");
	const navigate = useNavigate();
	const loadGame = useGameStore((s) => s.loadGame);
	const inGame = useGameStore((s) => Boolean(s.sessionId));
	const { saves, isLoading, failed, retry } = useSavedSessions();
	const [loadingId, setLoadingId] = useState<string | null>(null);

	const load = async (id: string) => {
		setLoadingId(id);
		try {
			await loadGame(id);
			navigate("/game");
		} catch (error) {
			toast.error("Couldn’t load that save", {
				description: errorMessage(error, "The save may be damaged."),
			});
			setLoadingId(null);
		}
	};

	return (
		<main className="h-dvh animate-fade">
			<SplitPage
				title="Load game"
				intro="Every turn is saved for you. Your own saves are marked."
				back={{
					label: inGame ? "Back to the game" : "Title screen",
					onClick: () => navigate(inGame ? "/game" : "/"),
				}}
				className="h-full"
			>
				{isLoading ? (
					<p className="flex items-center gap-2 text-muted">
						<Loader2 aria-hidden className="size-4 animate-spin" /> Reading
						saved games
					</p>
				) : failed ? (
					<EmptyState
						icon={<FolderOpen aria-hidden />}
						title="Saves unavailable"
						action={<Button onClick={retry}>Try again</Button>}
					>
						The game server didn’t return your saved games. Check that it is
						running.
					</EmptyState>
				) : saves.length === 0 ? (
					<EmptyState
						icon={<FolderOpen aria-hidden />}
						title="No saved games"
						action={
							<Button variant="primary" onClick={() => navigate("/new-game")}>
								Start a new game
							</Button>
						}
					>
						Games save automatically after every turn.
					</EmptyState>
				) : (
					<ul className="flex flex-col border-b">
						{saves.map((save) => (
							<li
								key={save.session_id}
								className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t py-5"
							>
								<div className="min-w-0 flex-1">
									<p className="flex flex-wrap items-baseline gap-x-3">
										<span className="font-display text-title">
											{save.player_name}
										</span>
										<span
											className={cn(
												"text-label",
												save.is_auto ? "text-faint" : "font-bold text-gilt",
											)}
										>
											{save.is_auto ? "Autosave" : "Saved"}
										</span>
									</p>
									<p className="text-body text-muted">
										{splitPlaceName(save.location_name).place} · turn{" "}
										{save.turn} · {formatRelativeTime(save.created_at)}
									</p>
								</div>
								<Button
									onClick={() => load(save.session_id)}
									loading={loadingId === save.session_id}
									disabled={loadingId !== null}
									aria-label={`Load ${save.player_name}, turn ${save.turn}`}
								>
									Load
								</Button>
							</li>
						))}
					</ul>
				)}
			</SplitPage>
		</main>
	);
}

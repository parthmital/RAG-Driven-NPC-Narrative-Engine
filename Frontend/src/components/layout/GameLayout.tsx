import { Navigate, Outlet, useLocation } from "react-router-dom";
import { GameNavigation } from "@/components/layout/GameNavigation";
import { PauseMenu } from "@/components/game/PauseMenu";
import { useGameStore } from "@/stores/gameStore";

export function GameLayout() {
	const sessionId = useGameStore((s) => s.sessionId);
	const { pathname } = useLocation();

	if (!sessionId) {
		return <Navigate to="/" replace />;
	}

	return (
		<div className="relative flex h-dvh flex-col">
			<a
				href="#main"
				onClick={(event) => {
					// Focus only: a hash in the address would add a history entry.
					event.preventDefault();
					document.getElementById("main")?.focus();
				}}
				className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:left-2 focus-visible:top-2 focus-visible:z-50 focus-visible:bg-gilt focus-visible:px-4 focus-visible:py-2 focus-visible:text-body focus-visible:font-bold focus-visible:text-gilt-ink"
			>
				Skip to the game
			</a>
			<GameNavigation />
			<main
				id="main"
				tabIndex={-1}
				className="min-h-0 min-w-0 flex-1 focus-visible:-outline-offset-2"
			>
				<div key={pathname} className="h-full animate-fade">
					<Outlet />
				</div>
			</main>
			<PauseMenu />
		</div>
	);
}

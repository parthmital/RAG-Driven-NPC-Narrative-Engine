import { useEffect } from "react";
import { GAME_TITLE } from "@/config/constants";
import { useGameStore } from "@/stores/gameStore";

/** Names the browser tab after the screen, so tabs and history stay readable. */
export function usePageTitle(page?: string) {
	const title = useGameStore((s) => s.metadata?.title) || GAME_TITLE;
	useEffect(() => {
		document.title = page ? `${page} · ${title}` : title;
	}, [page, title]);
}

import { NavLink } from "react-router-dom";
import { BookOpen, Map, Menu, ScrollText, Users } from "lucide-react";
import { ConnectionStatus } from "@/components/game/ConnectionStatus";
import { Tooltip } from "@/components/ui/Tooltip";
import { GAME_TITLE } from "@/config/constants";
import { useGameStore } from "@/stores/gameStore";
import { useUIStore } from "@/stores/uiStore";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
	{ to: "/game", label: "Scene", icon: ScrollText },
	{ to: "/world", label: "Map", icon: Map },
	{ to: "/npcs", label: "People", icon: Users },
	{ to: "/journal", label: "Journal", icon: BookOpen },
];

const ITEM =
	"flex min-h-14 border-t-2 border-transparent md:border-b-2 md:border-t-0 w-full flex-col items-center justify-center gap-1 font-display text-caption transition-colors duration-150 md:w-auto md:flex-row md:px-6 md:text-body md:tracking-wide";

/** Game views and the menu: a header on wide screens, a bar below on phones. */
export function GameNavigation() {
	const playerName = useGameStore((s) => s.playerName);
	const openModal = useUIStore((s) => s.openModal);
	return (
		<header className="order-last flex shrink-0 border-t pb-[env(safe-area-inset-bottom)] md:order-first md:grid md:grid-cols-[1fr_auto_1fr] md:items-center md:border-b md:border-t-0 md:px-6 md:pb-0">
			<p className="hidden font-display text-body tracking-wide text-gilt md:block">
				<span className="hidden lg:inline">{GAME_TITLE}</span>
			</p>
			<nav aria-label="Game" className="grid flex-[4] grid-cols-4 md:flex">
				{NAV_ITEMS.map(({ to, label, icon: Icon }) => (
					<NavLink
						key={to}
						to={to}
						className={({ isActive }) =>
							cn(
								ITEM,
								isActive
									? "border-gilt text-gilt"
									: "text-muted hover:text-text active:text-text",
							)
						}
					>
						<Icon aria-hidden className="size-5 md:hidden" />
						{label}
					</NavLink>
				))}
			</nav>
			<div className="flex flex-1 items-center justify-end">
				<span className="hidden max-w-32 truncate text-label text-muted lg:block">
					{playerName}
				</span>
				<span className="hidden md:block">
					<ConnectionStatus compact />
				</span>
				<span className="w-full md:w-auto [&>span]:w-full">
					<Tooltip label="Save, load, or leave" shortcut="Escape" side="nav">
						<button
							type="button"
							aria-keyshortcuts="Escape"
							onClick={() => openModal("pause")}
							className={cn(
								ITEM,
								"text-muted hover:text-text active:text-text md:gap-2 md:px-2",
							)}
						>
							<Menu aria-hidden className="size-5" />
							Menu
						</button>
					</Tooltip>
				</span>
			</div>
		</header>
	);
}

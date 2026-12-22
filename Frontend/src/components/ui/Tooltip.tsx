import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

// Padding, not margin, holds the gap, so the pointer can cross to the label.
const SIDES = {
	top: "bottom-full left-1/2 pb-2 -translate-x-1/2",
	bottom: "top-full left-1/2 pt-2 -translate-x-1/2",
	left: "right-full top-1/2 pr-2 -translate-y-1/2",
	// For the navigation: above the bar on phones, below the header otherwise.
	nav: "bottom-full right-0 pb-2 md:bottom-auto md:top-full md:pb-0 md:pt-2",
};

const HOVER_DELAY_MS = 300;

/**
 * Visual label shown on hover and keyboard focus, until the pointer or focus
 * leaves or Escape is pressed. The wrapped control must carry its own
 * accessible name; the tooltip is hidden from assistive tech.
 */
export function Tooltip({
	label,
	shortcut,
	side = "bottom",
	children,
}: {
	label: string;
	shortcut?: string;
	side?: keyof typeof SIDES;
	children: ReactNode;
}) {
	const [hovered, setHovered] = useState(false);
	const [focused, setFocused] = useState(false);
	const [open, setOpen] = useState(false);

	useEffect(() => {
		if (!hovered && !focused) {
			setOpen(false);
			return;
		}
		const timer = setTimeout(() => setOpen(true), focused ? 0 : HOVER_DELAY_MS);
		return () => clearTimeout(timer);
	}, [hovered, focused]);

	useEffect(() => {
		if (!open) return;
		const dismiss = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			setOpen(false);
			// Only a focused tooltip claims the key: a resting pointer must not
			// stop Escape from closing a dialog or opening the menu.
			if (focused) event.preventDefault();
		};
		window.addEventListener("keydown", dismiss, true);
		return () => window.removeEventListener("keydown", dismiss, true);
	}, [open, focused]);

	return (
		<span
			className="relative inline-flex"
			onPointerEnter={(e) => e.pointerType !== "touch" && setHovered(true)}
			onPointerLeave={() => setHovered(false)}
			onFocus={(e) => setFocused(e.target.matches(":focus-visible"))}
			onBlur={() => setFocused(false)}
		>
			{children}
			{open && (
				<span
					aria-hidden
					className={cn("absolute z-50 animate-fade", SIDES[side])}
				>
					<span className="flex items-center gap-2 whitespace-nowrap border border-faint/60 bg-raised px-2.5 py-1 text-caption text-text">
						{label}
						{shortcut && (
							<kbd className="border border-faint/60 px-1 font-ui text-muted">
								{shortcut}
							</kbd>
						)}
					</span>
				</span>
			)}
		</span>
	);
}

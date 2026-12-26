import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Ornament } from "@/components/ui/Ornament";
import { IconButton } from "@/components/ui/IconButton";

const FOCUSABLE =
	'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface ModalProps {
	open: boolean;
	onClose: () => void;
	title: string;
	/** "center" for dialogs, "left" for a full-height side sheet. */
	placement?: "center" | "left";
	children: ReactNode;
}

/** Dialog with backdrop, focus trap, Escape and outside-click close, and focus return. */
export function Modal({
	open,
	onClose,
	title,
	placement = "center",
	children,
}: ModalProps) {
	const titleId = useId();
	const panelRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;
		const previous = document.activeElement as HTMLElement | null;
		const panel = panelRef.current;
		const first =
			panel?.querySelector<HTMLElement>("[data-autofocus]") ??
			panel?.querySelector<HTMLElement>(FOCUSABLE);
		(first ?? panel)?.focus();
		return () => previous?.focus();
	}, [open]);

	// On the window, because an action in the dialog can remove the focused
	// control, and keys then go to the page body.
	useEffect(() => {
		if (!open) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			const panel = panelRef.current;
			if (!panel || event.defaultPrevented) return;
			if (event.key === "Escape") {
				event.preventDefault();
				onClose();
				return;
			}
			if (event.key !== "Tab") return;
			const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
			if (items.length === 0) return;
			const first = items[0];
			const last = items[items.length - 1];
			const active = document.activeElement;
			const isOutside = !panel.contains(active);
			if (event.shiftKey && (active === first || isOutside)) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && (active === last || isOutside)) {
				event.preventDefault();
				first.focus();
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [open, onClose]);

	const isSheet = placement === "left";

	return createPortal(
		<AnimatePresence>
			{open && (
				<div
					className={cn(
						"fixed inset-0 z-50 flex",
						isSheet ? "justify-start" : "items-center justify-center p-4",
					)}
				>
					<motion.div
						aria-hidden
						className="absolute inset-0 bg-ground/85"
						initial={{ opacity: 0 }}
						animate={{ opacity: 1 }}
						exit={{ opacity: 0 }}
						transition={{ duration: 0.18 }}
						onClick={onClose}
					/>
					<motion.div
						ref={panelRef}
						role="dialog"
						aria-modal="true"
						aria-labelledby={titleId}
						tabIndex={-1}
						className={cn(
							"relative flex flex-col border bg-surface",
							isSheet
								? "h-full w-[min(26rem,100%)] border-y-0 border-l-0"
								: "max-h-full w-full max-w-sm border-gilt/50",
						)}
						initial={isSheet ? { x: "-100%" } : { opacity: 0, y: 8 }}
						animate={isSheet ? { x: 0 } : { opacity: 1, y: 0 }}
						exit={isSheet ? { x: "-100%" } : { opacity: 0, y: 8 }}
						transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
					>
						<div className="flex items-center justify-between gap-2 pb-1 pl-6 pr-3 pt-4">
							<h2 id={titleId} className="text-headline">
								{title}
							</h2>
							<IconButton
								label="Close"
								icon={<X aria-hidden className="size-5" />}
								onClick={onClose}
								tooltipSide="left"
							/>
						</div>
						<Ornament className="mb-3 px-6" />
						<div className="min-h-0 flex-1 scroll-area">{children}</div>
					</motion.div>
				</div>
			)}
		</AnimatePresence>,
		document.body,
	);
}

import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

/**
 * List beside detail on wide screens. Below lg only one shows at a time:
 * the list until something is opened, then the detail with a back button.
 */
export function MasterDetail({
	title,
	listLabel,
	list,
	detail,
	detailKey,
	detailOpen,
	onBack,
}: {
	/** Page heading for assistive tech; the tabs already name the page on screen. */
	title: string;
	listLabel: string;
	list: ReactNode;
	detail: ReactNode;
	/** Identity of the shown detail; a new one fades in scrolled to the top. */
	detailKey?: string;
	/** Whether the detail is showing on narrow screens. */
	detailOpen: boolean;
	onBack: () => void;
}) {
	const rootRef = useRef<HTMLDivElement>(null);
	const isFirstRender = useRef(true);

	// Opening or closing the detail can hide or replace the focused control.
	// Keep keyboard and screen-reader users at the content that took its place.
	useEffect(() => {
		if (isFirstRender.current) {
			isFirstRender.current = false;
			return;
		}
		const active = document.activeElement as HTMLElement | null;
		if (active && active !== document.body && active.offsetParent) return;
		rootRef.current
			?.querySelector<HTMLElement>(
				detailOpen ? "[data-detail]" : '[aria-current="true"]',
			)
			?.focus();
	}, [detailOpen, detailKey]);

	return (
		<div
			ref={rootRef}
			className="grid h-full min-h-0 lg:grid-cols-[20rem_minmax(0,1fr)]"
		>
			<h1 className="sr-only">{title}</h1>
			<nav
				aria-label={listLabel}
				className={cn(
					"min-h-0 scroll-area border-r bg-surface",
					detailOpen && "hidden lg:block",
				)}
			>
				{list}
			</nav>
			<section
				key={detailKey}
				data-detail
				tabIndex={-1}
				className={cn("min-h-0 scroll-area", !detailOpen && "hidden lg:block")}
			>
				<div className="mx-auto flex max-w-3xl animate-fade flex-col gap-6 px-5 py-6 sm:px-8 sm:py-8">
					<Button
						variant="ghost"
						icon={<ArrowLeft aria-hidden className="size-4" />}
						onClick={onBack}
						className="-ml-3 self-start lg:hidden"
					>
						{listLabel}
					</Button>
					{detail}
				</div>
			</section>
		</div>
	);
}

/** One selectable row in a MasterDetail list. */
export function ListRow({
	selected,
	onSelect,
	children,
}: {
	selected: boolean;
	onSelect: () => void;
	children: ReactNode;
}) {
	return (
		<li>
			<button
				type="button"
				aria-current={selected || undefined}
				onClick={onSelect}
				className={cn(
					"flex w-full flex-col gap-1 border-b border-l-2 px-5 py-4 text-left transition-colors duration-150",
					selected
						? "border-l-gilt bg-raised"
						: "border-l-transparent hover:bg-raised/50 active:bg-raised",
				)}
			>
				{children}
			</button>
		</li>
	);
}

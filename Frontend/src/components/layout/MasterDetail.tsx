import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Ornament } from "@/components/ui/Ornament";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

/**
 * A picture to choose from beside the chosen thing. Below lg only one shows at
 * a time: the picture until something is opened, then the detail with a back
 * button. Mark the chosen control in the picture with aria-current.
 */
export function MasterDetail({
	title,
	intro,
	pickerLabel,
	picker,
	detail,
	detailKey,
	detailOpen,
	onBack,
}: {
	title: string;
	intro: string;
	/** Name of the picker, also the back button's label. */
	pickerLabel: string;
	picker: ReactNode;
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
		// Safari focuses the page around a clicked button, not the button itself.
		const active = document.activeElement as HTMLElement | null;
		if (active?.offsetParent && !active.contains(rootRef.current)) return;
		rootRef.current
			?.querySelector<HTMLElement>(
				detailOpen ? "[data-detail]" : '[aria-current="true"]',
			)
			?.focus();
	}, [detailOpen, detailKey]);

	return (
		<div
			ref={rootRef}
			className="grid h-full min-h-0 lg:grid-cols-[minmax(0,1fr)_26rem]"
		>
			<div
				className={cn(
					"scroll-area flex min-h-0 flex-col",
					detailOpen && "hidden lg:flex",
				)}
			>
				<header className="px-5 pt-6 sm:px-10 sm:pt-10">
					<h1 className="text-headline sm:text-hero">{title}</h1>
					<Ornament className="my-3 max-w-md" />
					<p className="font-read text-read text-muted">{intro}</p>
				</header>
				<nav aria-label={pickerLabel} className="flex flex-1 flex-col">
					{picker}
				</nav>
			</div>
			<section
				key={detailKey}
				data-detail
				aria-label="Details"
				tabIndex={-1}
				className={cn(
					"scroll-area min-h-0 bg-surface focus-visible:-outline-offset-2 lg:border-l",
					!detailOpen && "hidden lg:block",
				)}
			>
				<div className="mx-auto flex max-w-2xl animate-fade flex-col gap-7 px-5 py-6 sm:px-8 sm:py-10">
					<Button
						variant="ghost"
						icon={<ArrowLeft aria-hidden className="size-4" />}
						onClick={onBack}
						className="-ml-5 self-start lg:hidden"
					>
						{pickerLabel}
					</Button>
					{detail}
				</div>
			</section>
		</div>
	);
}

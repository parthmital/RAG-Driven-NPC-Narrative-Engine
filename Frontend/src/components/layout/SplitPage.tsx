import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { Ornament } from "@/components/ui/Ornament";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

/**
 * Page with its heading in a column of its own on wide screens and above the
 * content on narrow ones.
 */
export function SplitPage({
	title,
	intro,
	back,
	className,
	children,
}: {
	title: string;
	intro?: string;
	/** Where the page came from, for pages outside the game navigation. */
	back?: { label: string; onClick: () => void };
	className?: string;
	children: ReactNode;
}) {
	return (
		<div className={cn("scroll-area", className)}>
			<div className="mx-auto grid max-w-6xl gap-8 px-5 py-6 sm:px-10 sm:py-10 lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-16 lg:py-16">
				<header className="flex flex-col items-start gap-4 self-start lg:sticky lg:top-16">
					{back && (
						<Button
							variant="ghost"
							icon={<ArrowLeft aria-hidden className="size-4" />}
							onClick={back.onClick}
							className="-ml-5"
						>
							{back.label}
						</Button>
					)}
					<h1 className="text-headline sm:text-hero">{title}</h1>
					<Ornament />
					{intro && (
						<p className="max-w-prose font-read text-read text-muted">
							{intro}
						</p>
					)}
				</header>
				<div className="min-w-0">{children}</div>
			</div>
		</div>
	);
}

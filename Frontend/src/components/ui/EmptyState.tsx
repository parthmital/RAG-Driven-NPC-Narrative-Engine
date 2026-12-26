import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Says what is missing and, when possible, what to do next. */
export function EmptyState({
	icon,
	title,
	pageTitle = false,
	children,
	action,
	className,
}: {
	icon: ReactNode;
	title: string;
	/** The empty state is the whole page, so its title is the page heading. */
	pageTitle?: boolean;
	children?: ReactNode;
	action?: ReactNode;
	className?: string;
}) {
	const Title = pageTitle ? "h1" : "p";
	return (
		<div
			className={cn(
				"flex flex-col items-center justify-center gap-3 px-6 py-12 text-center",
				className,
			)}
		>
			<span className="text-faint [&>svg]:size-8">{icon}</span>
			<Title className="font-display text-headline">{title}</Title>
			{children && <p className="max-w-sm text-body text-muted">{children}</p>}
			{action && <div className="mt-2">{action}</div>}
		</div>
	);
}

/** Small heading for a panel section. */
export function SectionLabel({
	id,
	children,
	count,
}: {
	id?: string;
	children: ReactNode;
	count?: number;
}) {
	return (
		<h3
			id={id}
			className="flex items-center gap-2 font-display text-body font-semibold text-gilt"
		>
			{children}
			{count !== undefined && (
				<span className="font-ui text-label font-normal tabular-nums text-faint">
					{count}
				</span>
			)}
		</h3>
	);
}

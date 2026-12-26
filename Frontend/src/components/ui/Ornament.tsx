import { cn } from "@/lib/utils";

/** Gold hairline from a lozenge, under a title. */
export function Ornament({ className }: { className?: string }) {
	return (
		<span
			aria-hidden
			className={cn("flex w-full items-center gap-2", className)}
		>
			<span className="size-1.5 rotate-45 bg-gilt" />
			<span className="h-px flex-1 bg-gilt/40" />
		</span>
	);
}

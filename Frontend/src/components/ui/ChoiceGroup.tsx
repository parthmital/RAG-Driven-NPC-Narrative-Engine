import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface Choice {
	value: string;
	label: string;
	description?: string;
	/** Shown under the text in the "people" variant. */
	media?: ReactNode;
}

interface ChoiceGroupProps {
	/** Accessible name of the group. */
	label: string;
	choices: Choice[];
	value: string | null;
	onChange: (value: string) => void;
	/**
	 * "pills" for short options, "cards" for options with descriptions, and
	 * "people" for a row that scrolls sideways.
	 */
	variant?: "pills" | "cards" | "people";
	disabled?: boolean;
	invalid?: boolean;
	className?: string;
}

/** Custom radio group with roving focus and arrow-key selection. */
export function ChoiceGroup({
	label,
	choices,
	value,
	onChange,
	variant = "pills",
	disabled = false,
	invalid = false,
	className,
}: ChoiceGroupProps) {
	const refs = useRef<(HTMLButtonElement | null)[]>([]);
	const selectedIndex = choices.findIndex((c) => c.value === value);
	const focusIndex = selectedIndex === -1 ? 0 : selectedIndex;

	const moveTo = (index: number) => {
		const next = (index + choices.length) % choices.length;
		onChange(choices[next].value);
		refs.current[next]?.focus();
	};

	const handleKeyDown = (event: React.KeyboardEvent, index: number) => {
		if (event.key === "ArrowRight" || event.key === "ArrowDown") {
			event.preventDefault();
			moveTo(index + 1);
		} else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
			event.preventDefault();
			moveTo(index - 1);
		} else if (event.key === "Home" || event.key === "End") {
			event.preventDefault();
			moveTo(event.key === "Home" ? 0 : -1);
		}
	};

	return (
		<div className={className}>
			<div
				role="radiogroup"
				aria-label={label}
				aria-invalid={invalid || undefined}
				className={cn(
					variant === "pills" && "flex flex-wrap gap-2",
					variant === "cards" && "grid gap-2 sm:grid-cols-2",
					variant === "people" && "no-scrollbar flex overflow-x-auto",
				)}
			>
				{choices.map((choice, index) => {
					const checked = choice.value === value;
					return (
						<button
							key={choice.value}
							ref={(el) => (refs.current[index] = el)}
							type="button"
							role="radio"
							aria-checked={checked}
							tabIndex={index === focusIndex ? 0 : -1}
							disabled={disabled}
							onClick={() => onChange(choice.value)}
							onKeyDown={(e) => handleKeyDown(e, index)}
							className={cn(
								"text-left disabled:cursor-not-allowed disabled:opacity-60",
								variant === "people"
									? cn(
											"flex min-w-36 shrink-0 flex-col justify-between gap-2 border-t-2 px-4 pb-3 pt-2 transition-colors duration-150 focus-visible:-outline-offset-2",
											checked
												? "border-gilt bg-gilt/15 text-gilt"
												: "border-line text-muted hover:border-faint hover:text-text",
										)
									: cn(
											"transition-colors duration-150 border",
											variant === "pills"
												? "min-h-11 whitespace-nowrap px-5 text-body font-medium"
												: "flex min-h-20 flex-col gap-0.5 px-5 py-3",
											checked
												? "border-gilt bg-gilt/15 text-text"
												: cn(
														"border-faint/50 text-muted hover:border-muted hover:text-text",
														invalid && "border-ember/70",
													),
										),
							)}
						>
							{variant === "pills" ? (
								choice.label
							) : (
								<span className="flex flex-col gap-0.5">
									<span
										className={cn(
											"whitespace-nowrap font-display text-body font-semibold",
											variant === "cards" && checked && "text-gilt",
										)}
									>
										{choice.label}
									</span>
									{choice.description && (
										<span className="text-label text-muted">
											{choice.description}
										</span>
									)}
								</span>
							)}
							{choice.media}
						</button>
					);
				})}
			</div>
		</div>
	);
}

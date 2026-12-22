import { layoutMap } from "@/lib/mapLayout";
import { splitPlaceName } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { LocationInfo } from "@/contracts/api";

/** The district as a chart: places are buttons, passages are lines. */
export function MapChart({
	locations,
	currentId,
	reachableIds,
	selectedId,
	onSelect,
}: {
	locations: LocationInfo[];
	currentId: string;
	reachableIds: string[];
	selectedId?: string;
	onSelect: (id: string) => void;
}) {
	const { columns, rows, nodes, edges } = layoutMap(locations);
	const at = (id: string) => {
		const { column, row } = nodes.get(id)!;
		return {
			x: ((column + 0.5) / columns) * 100,
			y: ((row + 0.5) / rows) * 100,
		};
	};

	return (
		<div
			className="relative mx-1 mb-16 mt-4 max-w-6xl flex-1 sm:mx-6"
			style={{ minHeight: `${rows * 9}rem` }}
		>
			<svg
				aria-hidden
				viewBox="0 0 100 100"
				preserveAspectRatio="none"
				fill="none"
				className="absolute inset-0 size-full"
			>
				{edges.map(([from, to]) => {
					const a = at(from);
					const b = at(to);
					// The gutter between columns, so lines never cross a label.
					const middle = (a.x + b.x) / 2;
					const open = from === currentId || to === currentId;
					return (
						<path
							key={`${from}-${to}`}
							d={`M${a.x} ${a.y}H${middle}V${b.y}H${b.x}`}
							vectorEffect="non-scaling-stroke"
							strokeWidth={open ? 2 : 1.5}
							strokeDasharray={open ? undefined : "3 6"}
							className={open ? "stroke-gilt" : "stroke-faint"}
						/>
					);
				})}
			</svg>
			<ul>
				{locations.map((location) => {
					const { x, y } = at(location.id);
					const isHere = location.id === currentId;
					const isSelected = location.id === selectedId;
					const isNear = reachableIds.includes(location.id);
					return (
						<li
							key={location.id}
							className="absolute max-w-[11rem] -translate-x-1/2 -translate-y-5"
							style={{
								left: `${x}%`,
								top: `${y}%`,
								// A share of the chart, so columns never overlap.
								width: `calc(${100 / columns}% - 0.375rem)`,
							}}
						>
							<button
								type="button"
								aria-current={isSelected || undefined}
								onClick={() => onSelect(location.id)}
								className="group flex w-full flex-col items-center gap-2 px-0.5 pb-1 pt-3 text-center"
							>
								<span
									aria-hidden
									className={cn(
										"size-4 rotate-45 border transition-colors duration-150",
										isHere
											? "border-gilt bg-gilt"
											: "border-gilt/80 bg-ground group-hover:bg-gilt/40",
										isSelected &&
											"outline outline-1 outline-offset-4 outline-gilt",
									)}
								/>
								<span className="flex w-full flex-col">
									<span
										className={cn(
											"font-display text-caption font-semibold leading-tight sm:text-body",
											isHere || isSelected ? "text-gilt" : "text-text",
										)}
									>
										{splitPlaceName(location.name).place}
									</span>
									<span className="text-caption text-muted">
										{isHere
											? "You are here"
											: isNear
												? "Next door"
												: "Far away"}
									</span>
									{location.npcs_present.length > 0 && (
										<span className="text-caption text-arcane">
											{location.npcs_present.map((n) => n.name).join(", ")}
										</span>
									)}
								</span>
							</button>
						</li>
					);
				})}
			</ul>
		</div>
	);
}

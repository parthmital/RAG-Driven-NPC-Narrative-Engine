export interface MapPlace {
	id: string;
	connected_to: string[];
}

export interface MapLayout {
	columns: number;
	rows: number;
	/** Column is the distance from the first place. Rows can be fractional. */
	nodes: Map<string, { column: number; row: number }>;
	/** Each connection once. */
	edges: [string, string][];
}

/**
 * Lay places out as a tree that grows rightwards from the first place. The
 * result depends only on the world, so the map never shifts as you travel.
 */
export function layoutMap(places: MapPlace[]): MapLayout {
	const byId = new Map(places.map((place) => [place.id, place]));
	const nodes: MapLayout["nodes"] = new Map();
	const children = new Map<string, string[]>();
	const seen = new Set<string>();
	let columns = 0;
	let rows = 0;

	const place = (id: string, column: number): number => {
		columns = Math.max(columns, column + 1);
		const below = (children.get(id) ?? []).map((child) =>
			place(child, column + 1),
		);
		const row = below.length
			? (below[0] + below[below.length - 1]) / 2
			: rows++;
		nodes.set(id, { column, row });
		return row;
	};

	for (const root of places) {
		if (seen.has(root.id)) continue;
		seen.add(root.id);
		const queue = [root.id];
		for (const id of queue) {
			const next = byId
				.get(id)!
				.connected_to.filter((to) => byId.has(to) && !seen.has(to));
			next.forEach((to) => seen.add(to));
			children.set(id, next);
			queue.push(...next);
		}
		place(root.id, 0);
	}

	const edges = new Map<string, [string, string]>();
	for (const from of places) {
		for (const to of from.connected_to) {
			if (!byId.has(to)) continue;
			const pair = [from.id, to].sort() as [string, string];
			edges.set(pair.join(" "), pair);
		}
	}
	return { columns, rows, nodes, edges: [...edges.values()] };
}

import { describe, expect, it } from "vitest";
import { layoutMap } from "@/lib/mapLayout";

const place = (id: string, ...connected_to: string[]) => ({ id, connected_to });

describe("layoutMap", () => {
	it("puts each place one column further than the place it is reached from", () => {
		const { nodes, columns } = layoutMap([
			place("hall", "cellar", "yard"),
			place("cellar", "hall"),
			place("yard", "hall", "alley"),
			place("alley", "yard"),
		]);
		expect(nodes.get("hall")?.column).toBe(0);
		expect(nodes.get("cellar")?.column).toBe(1);
		expect(nodes.get("alley")?.column).toBe(2);
		expect(columns).toBe(3);
	});

	it("never puts two places on the same spot, with loops and islands", () => {
		const { nodes } = layoutMap([
			place("a", "b", "c"),
			place("b", "a", "c"),
			place("c", "a", "b"),
			place("island"),
		]);
		const spots = [...nodes.values()].map((n) => `${n.column},${n.row}`);
		expect(spots).toHaveLength(4);
		expect(new Set(spots).size).toBe(4);
	});

	it("draws a two-way connection once and skips unknown places", () => {
		const { edges } = layoutMap([place("a", "b", "ghost"), place("b", "a")]);
		expect(edges).toEqual([["a", "b"]]);
	});
});

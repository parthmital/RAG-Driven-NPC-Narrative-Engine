import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	apiClient,
	wsService,
	type GameStateResponse,
	type NPCInfo,
} from "@/services/api";
import { useGameStore } from "@/stores/gameStore";

const npc = (id: string) =>
	({ id, name: id, location_id: "hall", trust: 0 }) as NPCInfo;

function stateOf(sessionId: string, turn: number, currency: number) {
	return {
		session_id: sessionId,
		turn,
		location: {
			id: "hall",
			name: "Hall",
			description: "",
			connected_to: [],
			npcs_present: [npc(`${sessionId}-host`)],
			objects_here: [],
			state: {},
		},
		player: { inventory: [], moral_alignment: 50, currency },
		relationships: {},
		journal: [],
		clues: [],
		dialogue_history: [],
	} as unknown as GameStateResponse;
}

describe("gameStore sessions", () => {
	const states: Record<string, GameStateResponse> = {
		one: stateOf("one", 4, 80),
		two: stateOf("two", 9, 100),
	};

	beforeEach(() => {
		vi.spyOn(wsService, "connect").mockReturnValue();
		vi.spyOn(apiClient, "loadSession").mockImplementation(async (id) => ({
			session_id: id,
			player_name: id,
			turn: states[id].turn,
			active_npc_id: null,
			current_location_id: "hall",
			created_at: 0,
		}));
		vi.spyOn(apiClient, "getGameState").mockImplementation(
			async (id) => states[id],
		);
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("does not carry people from one game into another", async () => {
		const { loadGame } = useGameStore.getState();
		await loadGame("one");
		await loadGame("two");
		expect(Object.keys(useGameStore.getState().npcs)).toEqual(["two-host"]);
	});

	it("reports purse changes during play, not when a save opens", async () => {
		const purseNotes = () =>
			useGameStore
				.getState()
				.dialogueHistory.filter((m) => m.content.startsWith("Purse"));
		await useGameStore.getState().loadGame("one");
		expect(purseNotes()).toHaveLength(0);

		vi.mocked(apiClient.getGameState).mockResolvedValue(stateOf("one", 5, 70));
		await useGameStore.getState().refreshState();
		expect(purseNotes().map((m) => m.content)).toEqual([
			"Purse -10 coins, now 70.",
		]);
	});

	it("remembers a failed metadata request so the screen can offer a retry", async () => {
		vi.spyOn(console, "error").mockReturnValue();
		const request = vi
			.spyOn(apiClient, "getMetadata")
			.mockRejectedValueOnce(new Error("offline"))
			.mockResolvedValueOnce({ title: "T", description: "" });
		await useGameStore.getState().fetchMetadata();
		expect(useGameStore.getState().metadataFailed).toBe(true);
		await useGameStore.getState().fetchMetadata();
		expect(useGameStore.getState()).toMatchObject({
			metadataFailed: false,
			metadata: { title: "T" },
		});
		expect(request).toHaveBeenCalledTimes(2);
	});
});

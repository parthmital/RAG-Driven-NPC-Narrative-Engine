import { create } from "zustand";
import type { Clue, DialogueMessage, JournalEntry, NPC } from "@/types/game";
import {
	apiClient,
	wsService,
	type GameStateResponse,
	type ActionResponse,
	type NPCInfo,
	type SessionInfo,
	type WSOutMessage,
	type GameMetadataResponse,
} from "@/services/api";
import {
	errorMessage,
	systemMessage,
	toClues,
	toDialogueHistory,
	toDialogueMessages,
	toFrontendNPC,
	toInventory,
	toJournal,
	type InventoryItem,
} from "@/stores/mappers";
import { GAME_CONSTANTS, WS_CONFIG } from "@/config/constants";
import { toast } from "sonner";

interface GameState {
	// Session
	sessionId: string | null;
	playerName: string | null;
	isConnected: boolean;

	// App Metadata
	metadata: GameMetadataResponse | null;
	metadataFailed: boolean;
	fetchMetadata: () => Promise<void>;

	// Location
	currentLocation: string;
	currentLocationName: string;
	currentLocationDescription: string;
	connectedLocations: string[];
	objectsHere: InventoryItem[];

	// Dialogue
	dialogueHistory: DialogueMessage[];
	addMessage: (msg: DialogueMessage) => void;

	// NPCs
	activeNPC: NPC | null;
	npcs: Record<string, NPC>;

	// Journal
	journalEntries: JournalEntry[];

	// Clues
	clues: Clue[];

	// Processing
	isProcessing: boolean;

	// Inventory & Currency
	inventory: InventoryItem[];
	currency: number;

	// Relationships
	relationships: Record<string, Record<string, number>>;

	// Turn
	turn: number;
	moralAlignment: number;

	// ── Backend integration actions ──────────────────────────

	/** Create a new game session on the backend */
	createSession: (metadata: {
		name: string;
		gender: string;
		age: number;
		occupation: string;
	}) => Promise<void>;

	/** Refresh state from the backend */
	refreshState: () => Promise<void>;

	/**
	 * Send player input (dialogue or command) to the backend. On failure the
	 * player's line is removed from the transcript and the error is rethrown.
	 */
	sendAction: (content: string, targetNpcId?: string) => Promise<void>;

	/** Directly move player to location */
	movePlayer: (locationId: string) => Promise<void>;

	/** Link two clues logically on the backend */
	linkClues: (id1: string, id2: string) => Promise<void>;

	/** Trigger manual save on backend */
	saveGame: () => Promise<boolean>;

	/** Load an existing session */
	loadGame: (sessionId: string) => Promise<void>;

	/** Disconnect and clean up */
	disconnect: () => void;

	/** Connect WebSocket to session */
	connectWebSocket: () => void;

	/** Pick up an object from current location */
	pickupObject: (objectId: string) => Promise<void>;

	/** Drop an object from inventory */
	dropObject: (objectId: string) => Promise<void>;
}

/** Everything that belongs to one game, cleared before another one opens. */
const NO_SESSION = {
	sessionId: null,
	playerName: null,
	isConnected: false,
	currentLocation: "",
	currentLocationName: "",
	currentLocationDescription: "",
	connectedLocations: [],
	objectsHere: [],
	dialogueHistory: [],
	activeNPC: null,
	npcs: {},
	journalEntries: [],
	clues: [],
	inventory: [],
	currency: 100,
	relationships: {},
	turn: 0,
	moralAlignment: GAME_CONSTANTS.INITIAL_MORAL_ALIGNMENT,
} satisfies Partial<GameState>;

/** State of an opened session, before its world has been fetched. */
const openedSession = (session: SessionInfo) => ({
	...NO_SESSION,
	sessionId: session.session_id,
	playerName: session.player_name,
});

export const useGameStore = create<GameState>((set, get) => ({
	...NO_SESSION,

	// App Metadata
	metadata: null,
	metadataFailed: false,
	fetchMetadata: async () => {
		set({ metadataFailed: false });
		try {
			const md = await apiClient.getMetadata();
			set({ metadata: md });
			if (md.description) {
				const metaDesc = document.querySelector('meta[name="description"]');
				if (metaDesc) {
					metaDesc.setAttribute("content", md.description);
				}
			}
		} catch (error) {
			console.error("[GameStore] Failed to fetch metadata:", error);
			set({ metadataFailed: true });
		}
	},

	addMessage: (msg) =>
		set((s) => ({
			dialogueHistory: [...s.dialogueHistory, msg],
		})),

	isProcessing: false,

	// ── Backend integration ─────────────────────────────────

	createSession: async (metadata) => {
		try {
			const session = await apiClient.createSession({
				...metadata,
			});
			set(openedSession(session));

			// Fetch full state
			await get().refreshState();

			// Connect WebSocket
			get().connectWebSocket();
		} catch (error) {
			console.error("[GameStore] Failed to create session:", error);
			throw error;
		}
	},

	refreshState: async () => {
		const {
			sessionId,
			currentLocation: knownLocation,
			currency: oldCurrency,
		} = get();
		if (!sessionId) return;

		try {
			const state: GameStateResponse = await apiClient.getGameState(sessionId);
			// Another game was opened while this one was loading.
			if (get().sessionId !== sessionId) return;
			let purseNote: string | null = null;

			const updates: Partial<GameState> = {
				turn: state.turn,
				relationships: state.relationships,
			};

			// Location
			if (state.location) {
				updates.currentLocation = state.location.id;
				updates.currentLocationName = state.location.name;
				updates.currentLocationDescription = state.location.description;
				updates.connectedLocations = state.location.connected_to;
				updates.objectsHere = toInventory(state.location.objects_here);
			}

			// Active NPC
			updates.activeNPC = state.active_npc
				? toFrontendNPC(state.active_npc)
				: null;

			// Player
			if (state.player) {
				const newCurrency = state.player.currency;

				// The first fetch of a session has nothing to compare with.
				if (oldCurrency !== newCurrency && knownLocation) {
					const diff = newCurrency - oldCurrency;
					const sign = diff > 0 ? "+" : "";
					purseNote = `Purse ${sign}${diff} coins, now ${newCurrency}.`;
					toast.info("Purse updated", { description: purseNote });
				}

				updates.inventory = toInventory(state.player.inventory);
				updates.moralAlignment = state.player.moral_alignment;
				updates.currency = newCurrency;
			}

			// All NPCs in location — accumulate
			if (state.location?.npcs_present) {
				const npcsRecord: Record<string, NPC> = { ...get().npcs };
				for (const npcInfo of state.location.npcs_present) {
					npcsRecord[npcInfo.id] = toFrontendNPC(npcInfo);
				}
				updates.npcs = npcsRecord;
			}

			// Journal, clues, and dialogue always sync from backend
			updates.journalEntries = toJournal(state.journal);
			updates.clues = toClues(state.clues);
			if (state.dialogue_history) {
				updates.dialogueHistory = toDialogueHistory(state.dialogue_history);
			}

			set(updates as GameState);
			if (purseNote) {
				get().addMessage(systemMessage(purseNote, `currency-${Date.now()}`));
			}
		} catch (error) {
			console.error("[GameStore] Failed to refresh state:", error);
		}
	},

	sendAction: async (content: string, targetNpcId?: string) => {
		const { sessionId } = get();
		if (!sessionId) {
			console.error("[GameStore] No active session");
			return;
		}

		const playerMessageId = `player-${Date.now()}`;

		// Add player message to history (slash commands are filtered in UI)
		get().addMessage({
			id: playerMessageId,
			type: "player",
			content,
			timestamp: Date.now(),
		});

		set({ isProcessing: true });

		try {
			const result: ActionResponse = await apiClient.sendAction(
				sessionId,
				content,
				targetNpcId,
			);

			toDialogueMessages(result).forEach(get().addMessage);
			// The turn may have changed the room, people, journal, and pack.
			await get().refreshState();
		} catch (error) {
			console.error("[GameStore] Action error:", error);
			set((s) => ({
				dialogueHistory: s.dialogueHistory.filter(
					(m) => m.id !== playerMessageId,
				),
			}));
			get().addMessage(
				systemMessage(
					`No reply (${errorMessage(error, "the game server did not respond")}). Your words are back in the message box.`,
					`err-${Date.now()}`,
					true,
				),
			);
			throw error;
		} finally {
			set({ isProcessing: false });
		}
	},

	movePlayer: async (locationId: string) => {
		const { sessionId, refreshState } = get();
		if (!sessionId) return;
		try {
			await apiClient.movePlayer(sessionId, locationId);
			await refreshState();
			const newLocName = get().currentLocationName;
			const msg = `You arrived at ${newLocName || "a new location"}.`;
			toast.success("Arrived", {
				description: msg,
			});
			get().addMessage(systemMessage(msg, `move-${Date.now()}`));
		} catch (error) {
			console.error("[GameStore] Failed to move player:", error);
			const errMsg = errorMessage(error, "Cannot travel there.");
			toast.error("Couldn’t travel", {
				description: errMsg,
			});
			get().addMessage(
				systemMessage(`Couldn’t travel: ${errMsg}`, `err-${Date.now()}`, true),
			);
			throw error;
		}
	},

	linkClues: async (id1: string, id2: string) => {
		const { sessionId, refreshState } = get();
		if (!sessionId) return;
		try {
			await apiClient.linkClues(sessionId, id1, id2);
			await refreshState();
		} catch (error) {
			console.error("[GameStore] Failed to link clues:", error);
			throw error;
		}
	},

	saveGame: async () => {
		const { sessionId } = get();
		if (!sessionId) return;
		try {
			await apiClient.saveSession(sessionId);
			get().addMessage(systemMessage("Game saved."));
			// Return true so callers know the save succeeded
			return true;
		} catch (error) {
			console.error("[GameStore] Save error:", error);
			return false;
		}
	},

	loadGame: async (sessionId: string) => {
		try {
			const session = await apiClient.loadSession(sessionId);
			set(openedSession(session));
			await get().refreshState();
			get().connectWebSocket();
		} catch (error) {
			console.error("[GameStore] Load error:", error);
			throw error;
		}
	},

	connectWebSocket: () => {
		const { sessionId } = get();
		if (!sessionId) return;

		wsService.clearListeners();

		// Connection state
		wsService.on("connection", (msg: WSOutMessage) => {
			const status = msg.payload.status as string;
			set({ isConnected: status === "connected" });
			if (msg.payload.code === WS_CONFIG.SESSION_NOT_FOUND) {
				toast.error("This game is no longer open", {
					description:
						"The game server restarted or closed it. Load your latest save from the menu.",
				});
			}
		});

		// NPC switched (from another client)
		wsService.on("npc_switched", (msg: WSOutMessage) => {
			const npcInfo = msg.payload as unknown as NPCInfo;
			const npc = toFrontendNPC(npcInfo);
			set({ activeNPC: npc });
		});

		wsService.connect(sessionId);
	},

	disconnect: () => {
		wsService.disconnect();
		set(NO_SESSION);
	},

	pickupObject: async (objectId: string) => {
		const { sessionId, refreshState, inventory } = get();
		if (!sessionId) return;
		try {
			await apiClient.pickupObject(sessionId, objectId);
			await refreshState();
			// Find newly added item by diffing inventories
			const newInventory = get().inventory;
			const newItem = newInventory.find(
				(i) => !inventory.some((old) => old.id === i.id),
			);
			const itemName = newItem?.name || "an item";
			toast.success("Taken", {
				description: `You took ${itemName}.`,
			});
			get().addMessage(systemMessage(`You took ${itemName}.`));
		} catch (error) {
			console.error("[GameStore] Pickup error:", error);
			toast.error("Couldn’t take it", {
				description: errorMessage(error, "Could not pick up the item."),
			});
			throw error;
		}
	},

	dropObject: async (objectId: string) => {
		const { sessionId, refreshState, inventory } = get();
		if (!sessionId) return;
		// Find the item name before dropping
		const droppedItem = inventory.find((i) => i.id === objectId);
		const itemName = droppedItem?.name || "an item";
		try {
			await apiClient.dropObject(sessionId, objectId);
			await refreshState();
			toast.success("Dropped", {
				description: `You left ${itemName} here.`,
			});
			get().addMessage(systemMessage(`You left ${itemName} here.`));
		} catch (error) {
			console.error("[GameStore] Drop error:", error);
			toast.error("Couldn’t drop it", {
				description: errorMessage(error, "Could not drop the item."),
			});
			throw error;
		}
	},
}));

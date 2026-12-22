/**
 * Global application constants — central repository for all tunables.
 */

/** Shown until the backend sends the world's own title. */
export const GAME_TITLE = "The Obsidian Flask";

/** Longest message the backend accepts. */
export const MAX_ACTION_CHARS = 2000;

export const API_BASE_URL = "/api/game";

export const WS_CONFIG = {
	HEARTBEAT_INTERVAL_MS: 30000,
	RECONNECT_BASE_DELAY_MS: 1000,
	RECONNECT_MAX_DELAY_MS: 30000,
	/** Close code when the backend no longer has the session open. */
	SESSION_NOT_FOUND: 4004,
};

export const GAME_CONSTANTS = {
	INITIAL_MORAL_ALIGNMENT: 50,
};

/** Speaker id the backend uses for the narrator. */
export const NARRATOR_ID = "narrator";

export const PLAYER_AGE = { MIN: 18, MAX: 120 };

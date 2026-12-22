import { WS_CONFIG } from "@/config/constants";
import type { WSOutMessage } from "@/contracts/api";

type WSCallback = (msg: WSOutMessage) => void;

class WebSocketService {
	private ws: WebSocket | null = null;
	private listeners: Map<string, WSCallback[]> = new Map();
	private reconnectAttempts = 0;
	private sessionId: string | null = null;
	private pingInterval: ReturnType<typeof setInterval> | null = null;
	private reconnectTimer: ReturnType<typeof setTimeout> | undefined;

	connect(sessionId: string, resetReconnects = true) {
		this.disconnect();

		this.sessionId = sessionId;
		if (resetReconnects) {
			this.reconnectAttempts = 0;
		}

		const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
		const host = window.location.host;
		const ws = new WebSocket(`${protocol}//${host}/ws/game/${sessionId}`);
		this.ws = ws;

		ws.onopen = () => {
			this.reconnectAttempts = 0;
			this.emitLocal("connection", {
				type: "connection",
				payload: { status: "connected" },
				timestamp: Date.now(),
			});

			this.pingInterval = setInterval(() => {
				this.send("ping", {});
			}, WS_CONFIG.HEARTBEAT_INTERVAL_MS);
		};

		ws.onmessage = (event) => {
			try {
				const msg: WSOutMessage = JSON.parse(event.data);
				this.emitLocal(msg.type, msg);
				this.emitLocal("*", msg);
			} catch {
				this.emitLocal("error", {
					type: "error",
					payload: { message: "Invalid WebSocket message" },
					timestamp: Date.now(),
				});
			}
		};

		ws.onclose = (event) => {
			// A replaced socket closes late and must not touch its successor.
			if (this.ws !== ws) return;
			this.clearPing();
			this.emitLocal("connection", {
				type: "connection",
				payload: { status: "disconnected", code: event.code },
				timestamp: Date.now(),
			});
			if (event.code !== 1000 && event.code !== WS_CONFIG.SESSION_NOT_FOUND) {
				this.handleReconnect();
			}
		};

		ws.onerror = () => {
			this.emitLocal("error", {
				type: "error",
				payload: { message: "WebSocket error" },
				timestamp: Date.now(),
			});
		};
	}

	disconnect() {
		this.clearPing();
		clearTimeout(this.reconnectTimer);
		if (this.ws) {
			const ws = this.ws;
			this.ws = null;
			ws.close(1000, "Client disconnect");
		}
		this.sessionId = null;
	}

	send(type: string, payload: unknown) {
		if (this.ws?.readyState === WebSocket.OPEN) {
			this.ws.send(JSON.stringify({ type, payload }));
		}
	}

	on(type: string, callback: WSCallback) {
		const existing = this.listeners.get(type) ?? [];
		this.listeners.set(type, [...existing, callback]);
	}

	off(type: string, callback: WSCallback) {
		const existing = this.listeners.get(type) ?? [];
		this.listeners.set(
			type,
			existing.filter((cb) => cb !== callback),
		);
	}

	clearListeners() {
		this.listeners.clear();
	}

	get isConnected(): boolean {
		return this.ws?.readyState === WebSocket.OPEN;
	}

	private emitLocal(type: string, msg: WSOutMessage) {
		const handlers = this.listeners.get(type) ?? [];
		handlers.forEach((callback) => callback(msg));
	}

	private clearPing() {
		if (this.pingInterval) {
			clearInterval(this.pingInterval);
			this.pingInterval = null;
		}
	}

	private handleReconnect() {
		if (this.sessionId) {
			this.reconnectAttempts++;
			const delay = Math.min(
				WS_CONFIG.RECONNECT_BASE_DELAY_MS * Math.pow(2, this.reconnectAttempts),
				WS_CONFIG.RECONNECT_MAX_DELAY_MS,
			);
			this.reconnectTimer = setTimeout(() => {
				if (this.sessionId) this.connect(this.sessionId, false);
			}, delay);
		}
	}
}

export const wsService = new WebSocketService();

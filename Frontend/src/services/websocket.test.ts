import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { wsService } from "@/services/websocket";

class FakeSocket {
	static OPEN = 1;
	static all: FakeSocket[] = [];
	readyState = FakeSocket.OPEN;
	sent: string[] = [];
	onopen?: () => void;
	onclose?: (event: { code: number }) => void;
	constructor() {
		FakeSocket.all.push(this);
	}
	send(data: string) {
		this.sent.push(data);
	}
	close() {}
}

beforeEach(() => {
	vi.useFakeTimers();
	FakeSocket.all = [];
	vi.stubGlobal("WebSocket", FakeSocket);
	vi.stubGlobal("window", {
		location: { protocol: "http:", host: "localhost:8080" },
	});
});
afterEach(() => {
	wsService.disconnect();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

it("ignores the late close of a socket that was replaced", () => {
	const statuses: unknown[] = [];
	wsService.on("connection", (msg) => statuses.push(msg.payload.status));
	wsService.connect("one");
	wsService.connect("two");
	const [first, second] = FakeSocket.all;
	second.onopen?.();
	first.onclose?.({ code: 1000 });
	vi.advanceTimersByTime(30_000);
	expect(statuses).toEqual(["connected"]);
	expect(second.sent).toHaveLength(1);
});

it("keeps reconnecting after a drop, but not to a closed session", () => {
	wsService.connect("one");
	for (let drops = 1; drops <= 8; drops++) {
		FakeSocket.all.at(-1)?.onclose?.({ code: 1006 });
		vi.advanceTimersByTime(30_000);
		expect(FakeSocket.all).toHaveLength(drops + 1);
	}
	FakeSocket.all.at(-1)?.onclose?.({ code: 4004 });
	vi.advanceTimersByTime(60_000);
	expect(FakeSocket.all).toHaveLength(9);
});

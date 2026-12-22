import { useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { apiClient } from "@/services/api";
import { ArchFrame } from "@/components/ui/ArchFrame";
import { GAME_TITLE } from "@/config/constants";
import { useGameStore } from "@/stores/gameStore";

const POLL_MS = 1000;
const SLOW_AFTER_S = 8;
const STUCK_AFTER_S = 90;

/** Holds the app until the backend reports ready, explaining long waits. */
export function BootGate({ children }: { children: ReactNode }) {
	const [ready, setReady] = useState(false);
	const [seconds, setSeconds] = useState(0);
	const fetchMetadata = useGameStore((s) => s.fetchMetadata);

	useEffect(() => {
		let timer: ReturnType<typeof setTimeout>;
		let stopped = false;
		const startedAt = Date.now();
		const poll = async () => {
			const isReady = await apiClient.pollReady();
			if (stopped) return;
			if (isReady) {
				void fetchMetadata();
				return setReady(true);
			}
			setSeconds(Math.round((Date.now() - startedAt) / 1000));
			timer = setTimeout(poll, POLL_MS);
		};
		void poll();
		return () => {
			stopped = true;
			clearTimeout(timer);
		};
	}, [fetchMetadata]);

	if (ready) return <>{children}</>;

	return (
		<main className="girih flex h-dvh flex-col items-center justify-center gap-6 bg-ground px-6 text-center">
			<ArchFrame className="w-24">
				<img src="/favicon.png" alt="" className="w-full" />
			</ArchFrame>
			<div className="flex flex-col items-center gap-2" role="status">
				<h1 className="text-headline text-gilt">{GAME_TITLE}</h1>
				<p className="flex items-center gap-2 text-body text-muted">
					<Loader2 aria-hidden className="size-4 animate-spin" />
					Waking the storyteller
				</p>
			</div>
			{seconds >= SLOW_AFTER_S && (
				<p className="max-w-md text-label text-faint">
					{seconds >= STUCK_AFTER_S
						? "Still waiting for the game server. If it isn't running, start it with npm run dev from the project folder; this page continues on its own."
						: "The first start loads the language model into memory, which can take a minute."}
				</p>
			)}
		</main>
	);
}

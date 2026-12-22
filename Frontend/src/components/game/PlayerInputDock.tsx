import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SendHorizontal } from "lucide-react";
import { useGameStore } from "@/stores/gameStore";
import { useUIStore } from "@/stores/uiStore";
import { MAX_ACTION_CHARS, NARRATOR_ID } from "@/config/constants";
import { ChoiceGroup } from "@/components/ui/ChoiceGroup";
import { Button } from "@/components/ui/Button";
import { TrustBar } from "@/components/game/TrustScale";
import { emotionOf } from "@/components/game/emotionStyles";
import { signed } from "@/lib/trust";
import { cn } from "@/lib/utils";

const HISTORY_LIMIT = 50;

/** Who to address and what to say. */
export function PlayerInputDock() {
	const [input, setInput] = useState("");
	const [history, setHistory] = useState<string[]>([]);
	const [historyIndex, setHistoryIndex] = useState(-1);
	const textareaRef = useRef<HTMLTextAreaElement>(null);

	const isProcessing = useGameStore((s) => s.isProcessing);
	const sendAction = useGameStore((s) => s.sendAction);
	const npcs = useGameStore((s) => s.npcs);
	const currentLocation = useGameStore((s) => s.currentLocation);
	const addresseeId = useUIStore((s) => s.addresseeId);
	const setAddressee = useUIStore((s) => s.setAddressee);

	const present = Object.values(npcs).filter(
		(npc) => npc.id !== NARRATOR_ID && npc.locationId === currentLocation,
	);
	const addressee = present.find((npc) => npc.id === addresseeId);

	// Someone who has left the room can no longer be addressed.
	useEffect(() => {
		if (addresseeId !== NARRATOR_ID && !addressee) setAddressee(NARRATOR_ID);
	}, [addresseeId, addressee, setAddressee]);

	// Grow with the text up to the CSS max height.
	useLayoutEffect(() => {
		const el = textareaRef.current;
		if (!el) return;
		el.style.height = "auto";
		el.style.height = `${el.scrollHeight}px`;
	}, [input]);

	const send = async () => {
		const text = input.trim();
		if (!text || isProcessing) return;
		setHistory((prev) => [text, ...prev].slice(0, HISTORY_LIMIT));
		setHistoryIndex(-1);
		setInput("");
		try {
			await sendAction(text, addresseeId);
		} catch {
			// The store explains the failure in the transcript; keep the words.
			setInput((current) => current || text);
		}
		textareaRef.current?.focus();
	};

	const recall = (index: number) => {
		setHistoryIndex(index);
		setInput(index === -1 ? "" : history[index]);
	};

	const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
			e.preventDefault();
			void send();
			return;
		}
		// Browse earlier lines only while not editing a draft.
		const browsing = input === "" || historyIndex !== -1;
		if (e.key === "ArrowUp" && browsing && history.length) {
			e.preventDefault();
			recall(Math.min(historyIndex + 1, history.length - 1));
		} else if (e.key === "ArrowDown" && historyIndex !== -1) {
			e.preventDefault();
			recall(historyIndex - 1);
		}
	};

	const isCommand = input.startsWith("/");
	const choices = [
		{
			value: NARRATOR_ID,
			label: "Narrator",
			description: "Tells the story",
		},
		...present.map((npc) => ({
			value: npc.id,
			label: npc.name,
			description: `${emotionOf(npc.emotionalState).label}, trust ${signed(npc.trust)}`,
			media: <TrustBar trust={npc.trust} />,
		})),
	];

	return (
		<div className="px-3 pb-3 sm:px-8 sm:pb-6">
			<div className="mx-auto flex max-w-3xl flex-col">
				<ChoiceGroup
					label="Speak to"
					variant="people"
					choices={choices}
					value={addresseeId}
					onChange={setAddressee}
					disabled={isProcessing}
				/>
				<div
					className={cn(
						"flex items-end gap-2 border border-faint/50 bg-surface p-2 pl-4 transition-colors focus-within:border-gilt",
						isCommand && "focus-within:border-arcane",
					)}
				>
					<label htmlFor="player-input" className="sr-only">
						Your words
					</label>
					<textarea
						id="player-input"
						ref={textareaRef}
						value={input}
						rows={1}
						maxLength={MAX_ACTION_CHARS}
						onChange={(e) => {
							setInput(e.target.value);
							setHistoryIndex(-1);
						}}
						onKeyDown={handleKeyDown}
						placeholder={
							addressee
								? `Say something to ${addressee.name}…`
								: "Say or do something…"
						}
						className={cn(
							"max-h-40 min-h-11 min-w-0 flex-1 resize-none bg-transparent py-2 font-read text-read text-text focus-visible:outline-none",
							isCommand && "font-ui text-arcane",
						)}
					/>
					<Button
						variant="primary"
						aria-keyshortcuts="Enter"
						icon={<SendHorizontal aria-hidden className="size-4" />}
						onClick={() => void send()}
						disabled={!input.trim() || isProcessing}
						className=""
					>
						Send
					</Button>
				</div>
			</div>
		</div>
	);
}

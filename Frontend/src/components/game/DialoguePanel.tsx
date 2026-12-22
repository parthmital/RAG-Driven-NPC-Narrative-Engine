import { useEffect, useRef } from "react";
import { AlertTriangle, Info, TrendingDown, TrendingUp } from "lucide-react";
import { useGameStore } from "@/stores/gameStore";
import { useUIStore } from "@/stores/uiStore";
import { NARRATOR_ID } from "@/config/constants";
import { cn } from "@/lib/utils";
import { signed } from "@/lib/trust";
import type { DialogueMessage } from "@/types/game";

function TrustChange({ value }: { value: number }) {
	const up = value > 0;
	const Icon = up ? TrendingUp : TrendingDown;
	return (
		<p
			className={cn(
				"mt-1.5 flex items-center gap-1.5 text-label font-bold",
				up ? "text-arcane" : "text-ember",
			)}
		>
			<Icon aria-hidden className="size-4" />
			Trust {signed(value)}
		</p>
	);
}

function Entry({ msg }: { msg: DialogueMessage }) {
	if (msg.type === "system") {
		const isError = Boolean(msg.isError);
		const Icon = isError ? AlertTriangle : Info;
		return (
			<li
				className={cn(
					"flex animate-fade items-start gap-2 text-label",
					isError ? "text-ember" : "text-muted",
				)}
			>
				<Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
				{msg.content}
			</li>
		);
	}

	if (msg.type === "narration") {
		return (
			<li className="animate-fade whitespace-pre-line font-read text-read italic text-muted">
				{msg.content}
			</li>
		);
	}

	const isPlayer = msg.type === "player";
	return (
		<li className="animate-fade">
			<p
				className={cn(
					"mb-1 font-display text-body font-semibold tracking-wide",
					isPlayer ? "text-gilt" : "text-arcane",
				)}
			>
				{isPlayer ? "You" : msg.speaker}
			</p>
			<p className="whitespace-pre-line font-read text-read text-text [overflow-wrap:anywhere]">
				{msg.content}
			</p>
			{msg.trustChange ? <TrustChange value={msg.trustChange} /> : null}
		</li>
	);
}

function Thinking() {
	const addresseeId = useUIStore((s) => s.addresseeId);
	const npcs = useGameStore((s) => s.npcs);
	const name =
		addresseeId === NARRATOR_ID
			? "The narrator"
			: (npcs[addresseeId]?.name ?? "Someone");
	return (
		<li className="flex items-center gap-3" aria-live="polite">
			<span aria-hidden className="flex gap-1">
				{[0, 1, 2].map((i) => (
					<span
						key={i}
						className="animate-thinking size-1.5 rounded-full bg-arcane"
						style={{ animationDelay: `${i * 160}ms` }}
					/>
				))}
			</span>
			<p className="text-label text-muted">{name} is considering your words</p>
		</li>
	);
}

/** The conversation, set like subtitles: a name, then the line. */
export function DialoguePanel() {
	const dialogueHistory = useGameStore((s) => s.dialogueHistory);
	const isProcessing = useGameStore((s) => s.isProcessing);
	const scrollRef = useRef<HTMLDivElement>(null);
	const hasScrolled = useRef(false);

	// Slash commands are instructions to the engine, not part of the story.
	const visible = dialogueHistory.filter(
		(msg) => !(msg.type === "player" && msg.content.startsWith("/")),
	);

	const isOpening = !visible.some((msg) => msg.type === "player");

	// Scroll only this panel. A new story opens at its first line and a story
	// in progress at its last. New lines glide in.
	useEffect(() => {
		const el = scrollRef.current;
		if (!el) return;
		if (!hasScrolled.current && isOpening) {
			hasScrolled.current = visible.length > 0;
			return;
		}
		el.scrollTo({
			top: el.scrollHeight,
			behavior: hasScrolled.current ? "smooth" : "auto",
		});
		hasScrolled.current = true;
	}, [visible.length, isProcessing, isOpening]);

	return (
		<div
			ref={scrollRef}
			role="region"
			aria-label="Transcript"
			// Focusable, so the arrow keys can scroll it.
			tabIndex={0}
			className="scroll-area min-h-0 flex-1 focus-visible:-outline-offset-2"
		>
			<ol
				aria-label="Conversation"
				className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 sm:px-8 sm:py-10"
			>
				{visible.map((msg) => (
					<Entry key={msg.id} msg={msg} />
				))}
				{isProcessing && <Thinking />}
			</ol>
		</div>
	);
}

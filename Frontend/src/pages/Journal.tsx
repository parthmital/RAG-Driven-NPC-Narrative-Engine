import { BookOpen } from "lucide-react";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useGameStore } from "@/stores/gameStore";
import { EmptyState } from "@/components/ui/EmptyState";
import { SplitPage } from "@/components/layout/SplitPage";

const timeFormat = new Intl.DateTimeFormat(undefined, {
	hour: "2-digit",
	minute: "2-digit",
});

export default function JournalPage() {
	usePageTitle("Journal");
	const journalEntries = useGameStore((s) => s.journalEntries);
	const entries = [...journalEntries].sort((a, b) => b.timestamp - a.timestamp);

	return (
		<SplitPage
			title="Journal"
			intro="What you have learned, newest first."
			className="h-full"
		>
			{entries.length === 0 ? (
				<EmptyState
					icon={<BookOpen aria-hidden />}
					title="Nothing written yet"
					className="cartouche border"
				>
					Discoveries from your conversations are recorded here as the story
					unfolds.
				</EmptyState>
			) : (
				<ol className="flex flex-col border-b">
					{entries.map((entry, index) => (
						<li
							key={entry.id || index}
							className="flex flex-col gap-1 border-t py-6"
						>
							<time
								dateTime={new Date(entry.timestamp).toISOString()}
								className="text-label tabular-nums text-gilt"
							>
								{timeFormat.format(entry.timestamp)}
							</time>
							<p className="max-w-prose font-read text-read">{entry.content}</p>
						</li>
					))}
				</ol>
			)}
		</SplitPage>
	);
}

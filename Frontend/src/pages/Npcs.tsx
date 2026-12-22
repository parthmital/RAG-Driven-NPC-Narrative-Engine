import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { MessageCircle, Users } from "lucide-react";
import { useGameStore } from "@/stores/gameStore";
import { useUIStore } from "@/stores/uiStore";
import { usePageTitle } from "@/hooks/usePageTitle";
import { toTitleCase } from "@/lib/format";
import { signed } from "@/lib/trust";
import { Button } from "@/components/ui/Button";
import { EmptyState, SectionLabel } from "@/components/ui/EmptyState";
import { MasterDetail } from "@/components/layout/MasterDetail";
import { TrustBar, TrustScale } from "@/components/game/TrustScale";
import { cn } from "@/lib/utils";
import { emotionOf } from "@/components/game/emotionStyles";
import type { NPC } from "@/types/game";

function PersonDetail({ npc }: { npc: NPC }) {
	const navigate = useNavigate();
	const currentLocation = useGameStore((s) => s.currentLocation);
	const setAddressee = useUIStore((s) => s.setAddressee);
	const emotion = emotionOf(npc.emotionalState);
	const isHere = npc.locationId === currentLocation;

	const talk = () => {
		setAddressee(npc.id);
		navigate("/game");
	};

	return (
		<>
			<header className="flex flex-col gap-3">
				<h2 className="text-headline text-arcane">{npc.name}</h2>
				{npc.title && (
					<p className="font-read text-read text-muted">{npc.title}.</p>
				)}
				{isHere ? (
					<Button
						variant="primary"
						icon={<MessageCircle aria-hidden className="size-4" />}
						onClick={talk}
						className="self-start"
					>
						Speak to {npc.name}
					</Button>
				) : (
					<p className="text-body text-muted">
						Last seen at {toTitleCase(npc.locationId ?? "an unknown place")}. Go
						there to speak with them.
					</p>
				)}
			</header>

			<div className="flex flex-col gap-4">
				<SectionLabel>Trust in you: {signed(npc.trust)}</SectionLabel>
				<TrustScale
					name={npc.name}
					trust={npc.trust}
					thresholds={npc.trustThresholds}
				/>
			</div>

			<dl className="grid grid-cols-2 gap-6 border-y py-4">
				<div>
					<dt className="text-label text-faint">Mood</dt>
					<dd className={`font-display text-title ${emotion.color}`}>
						{emotion.label}
					</dd>
				</div>
				<div>
					<dt className="text-label text-faint">Relationship</dt>
					<dd className="font-display text-title">
						{toTitleCase(npc.relationshipTier)}
					</dd>
				</div>
			</dl>

			{npc.description && (
				<div className="flex flex-col gap-2">
					<SectionLabel>What you know</SectionLabel>
					<p className="font-read text-read text-muted">{npc.description}</p>
				</div>
			)}
		</>
	);
}

export default function NpcsPage() {
	usePageTitle("People");
	const npcs = useGameStore((s) => s.npcs);
	const currentLocation = useGameStore((s) => s.currentLocation);
	const people = Object.values(npcs);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [detailOpen, setDetailOpen] = useState(false);
	const selected = people.find((n) => n.id === selectedId) ?? people[0];

	if (people.length === 0) {
		return (
			<EmptyState pageTitle icon={<Users aria-hidden />} title="No one met yet">
				People you meet on your travels appear here with how they feel about
				you.
			</EmptyState>
		);
	}

	return (
		<MasterDetail
			title="People"
			intro="Those you have met, and how far they trust you."
			pickerLabel="Everyone you’ve met"
			detailKey={selected.id}
			detailOpen={detailOpen}
			onBack={() => setDetailOpen(false)}
			picker={
				<ul className="grid max-w-5xl gap-3 px-5 py-8 sm:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] sm:px-10">
					{people.map((npc) => {
						const emotion = emotionOf(npc.emotionalState);
						const isSelected = selected.id === npc.id;
						return (
							<li key={npc.id}>
								<button
									type="button"
									aria-current={isSelected || undefined}
									onClick={() => {
										setSelectedId(npc.id);
										setDetailOpen(true);
									}}
									className={cn(
										"flex w-full flex-col gap-4 border p-5 text-left transition-colors duration-150",
										isSelected
											? "border-gilt bg-raised/90"
											: "bg-surface hover:border-faint hover:bg-raised/80",
									)}
								>
									<span className="flex flex-col gap-1">
										<span className="font-display text-title font-semibold text-arcane">
											{npc.name}
										</span>
										<span className="flex justify-between gap-3 text-label text-muted">
											<span className={emotion.color}>
												{emotion.label}, trust {signed(npc.trust)}
											</span>
											{npc.locationId === currentLocation
												? "Here with you"
												: toTitleCase(npc.locationId ?? "")}
										</span>
									</span>
									<TrustBar
										trust={npc.trust}
										thresholds={npc.trustThresholds}
									/>
								</button>
							</li>
						);
					})}
				</ul>
			}
			detail={<PersonDetail npc={selected} />}
		/>
	);
}

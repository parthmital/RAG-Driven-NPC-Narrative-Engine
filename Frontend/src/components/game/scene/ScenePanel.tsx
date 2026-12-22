import { useGameStore } from "@/stores/gameStore";
import { PlaceSection } from "@/components/game/scene/PlaceSection";
import { ObjectsSection } from "@/components/game/scene/ObjectsSection";
import { PlayerSection } from "@/components/game/scene/PlayerSection";

/** Everything about the current room, in the order a player acts on it. */
export function ScenePanel() {
	// A new room fades in rather than swapping in place.
	const location = useGameStore((s) => s.currentLocation);
	return (
		<div
			key={location}
			className="flex animate-fade flex-col gap-8 px-6 pb-8 pt-7"
		>
			<PlaceSection />
			<ObjectsSection />
			<div className="border-t pt-7">
				<PlayerSection />
			</div>
		</div>
	);
}

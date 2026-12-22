import { PanelLeft } from "lucide-react";
import { DialoguePanel } from "@/components/game/DialoguePanel";
import { PlayerInputDock } from "@/components/game/PlayerInputDock";
import { ScenePanel } from "@/components/game/scene/ScenePanel";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { usePageTitle } from "@/hooks/usePageTitle";
import { useGameStore } from "@/stores/gameStore";
import { useUIStore } from "@/stores/uiStore";
import { splitPlaceName } from "@/lib/format";

/** The room beside the conversation. The room moves to a sheet below xl. */
export default function ScenePage() {
	usePageTitle("Scene");
	const locationName = useGameStore((s) => s.currentLocationName);
	const activeModal = useUIStore((s) => s.activeModal);
	const openModal = useUIStore((s) => s.openModal);
	const closeModal = useUIStore((s) => s.closeModal);

	return (
		<div className="flex h-full min-h-0">
			<h1 className="sr-only">Scene</h1>
			<aside
				aria-label="Scene"
				className="hidden w-[22rem] shrink-0 scroll-area border-r bg-surface xl:block"
			>
				<ScenePanel />
			</aside>
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="flex items-center justify-between gap-3 border-b py-1 pl-4 pr-1 sm:pl-8 xl:hidden">
					<p className="truncate font-display text-title">
						{splitPlaceName(locationName).place}
					</p>
					<Button
						variant="ghost"
						icon={<PanelLeft aria-hidden className="size-4" />}
						onClick={() => openModal("scene")}
					>
						Scene
					</Button>
				</div>
				<DialoguePanel />
				<PlayerInputDock />
			</div>
			<Modal
				open={activeModal === "scene"}
				onClose={closeModal}
				title="Scene"
				placement="left"
			>
				<ScenePanel />
			</Modal>
		</div>
	);
}

import { useEffect, useState } from "react";
import type { WorldBlueprint } from "../../shared/worldSchema";
import { WonderStage } from "./WonderStage";

/** Draws a story's 3D world from its approved blueprint, with no image upload. */
export function KidZoneScene({ blueprint }: { blueprint: WorldBlueprint }) {
  // The stage builds its scene on mount, then reacts to a new blueprint
  const [shown, setShown] = useState<WorldBlueprint | null>(null);
  useEffect(() => setShown(blueprint), [blueprint]);

  return (
    <div className="kidzone-scene-3d" role="img" aria-label={blueprint.title}>
      <WonderStage
        blueprint={shown}
        phase={shown ? "alive" : "idle"}
        visualQuality="stylized_diorama"
        heroSpriteDataUrl={null}
        speaking={false}
      />
    </div>
  );
}

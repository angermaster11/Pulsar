"use client";

import { useEffect, useRef, useState } from "react";
import { Companion } from "./companion";
import { drawPortrait } from "./companion-drawing";
import { OUTFITS, savedOutfit, saveOutfit, type OutfitId } from "./outfits";

const quiet = () => 0;

/** Dresses the robot on Home. The choice is kept in this browser. */
export function OutfitPicker() {
  const [chosen, setChosen] = useState<OutfitId | null>(null);
  const level = useRef(quiet);
  useEffect(() => setChosen(savedOutfit()), []);

  return (
    <div className="glass profile outfits">
      <div className="outfit-preview">
        {chosen && <Companion activity="idle" level={level} outfit={chosen} />}
      </div>
      <div className="outfit-grid" role="group" aria-label="Outfit">
        {(Object.keys(OUTFITS) as OutfitId[]).map((id) => (
          <button
            key={id}
            aria-pressed={id === chosen}
            onClick={() => {
              setChosen(id);
              saveOutfit(id);
            }}
          >
            <Portrait id={id} />
            {OUTFITS[id].label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Portrait({ id }: { id: OutfitId }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => drawPortrait(ref.current!, id), [id]);
  return <canvas ref={ref} aria-hidden="true" />;
}

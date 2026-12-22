/** Sur-relance à tapis : quelles mains envoyer par-dessus une ouverture. */
import { useMemo, useState } from "react";
import { CLASS_NAME } from "../../core/combos";
import { comboToClass, parseRange } from "../../core/range";
import { createStore, useStore } from "../../data/store";
import { useTask } from "../../workers/useTask";
import { NumberField, Segmented } from "../../ui/Fields";
import { bb, share, signedBb } from "../../ui/format";
import { Alert, Card, Stat } from "../../ui/Layout";
import { RangeEditor } from "../../ui/poker/RangeEditor";
import { ACTION_COLOR, RangeGrid, RangeLegend } from "../../ui/poker/RangeGrid";

type Seat = "bb" | "sb" | "autre";
interface RestealSpot {
  opening: string;
  size: number;
  stack: number;
  seat: Seat;
  ante: boolean;
}

const spotStore = createStore<RestealSpot>({ opening: "22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 86s+, 76s, 65s, 54s, A7o+, K9o+, Q9o+, J9o+, T9o", size: 2.1, stack: 18, seat: "bb", ante: true });
const POSTED: Record<Seat, number> = { bb: 1, sb: 0.5, autre: 0 };

export function Resteal() {
  const spot = useStore(spotStore);
  const change = (changes: Partial<RestealSpot>) => spotStore.set((previous) => ({ ...previous, ...changes }));
  const input = useMemo(() => {
    const openRange = comboToClass(parseRange(spot.opening).range);
    if (!openRange.some((weight) => weight > 0)) return null;
    return { openRange, openSize: spot.size, stack: spot.stack, heroPosted: POSTED[spot.seat], dead: 1.5 - POSTED[spot.seat] + (spot.ante ? 1 : 0) };
  }, [spot]);
  const { done, busy, failed } = useTask("resteal", input);
  const [selected, setSelected] = useState<number | null>(null);
  const result = done?.output;
  const layers = useMemo(() => (result ? [{ id: "tapis", label: "Tapis", color: ACTION_COLOR.allin, weights: result.shove }] : []), [result]);
  const answer = useMemo(() => (result ? [{ id: "paie", label: "Il paie", color: ACTION_COLOR.call, weights: result.callRange }] : []), [result]);

  return (
    <div className="split split--controls">
      <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
        <Card title="Tes mains à envoyer" note={`${bb(spot.stack)} par-dessus une ouverture à ${bb(spot.size)}.`} action={busy ? <span className="spinner" role="status" aria-label="Calcul en cours" /> : undefined}>
          {!input ? (
            <Alert tone="warn">Décris d'abord les mains avec lesquelles il ouvre.</Alert>
          ) : failed ? (
            <Alert tone="neg">Le calcul a échoué. Change un réglage pour le relancer.</Alert>
          ) : result ? (
            <>
              <div className="stats">
                <Stat label="Tu envoies" value={share(result.shoveFraction)} note="de tes mains" />
                <Stat label="Il abandonne" value={share(1 - result.callShare)} note="de ses ouvertures" />
              </div>
              <RangeGrid label="Sur-relance à tapis" layers={layers} selected={selected} onSelect={setSelected} />
              <RangeLegend layers={layers} rest="Autre chose" />
              <p className="small" aria-live="polite">
                {selected === null ? <span className="muted">Touche une main pour voir ce qu'elle rapporte.</span> : <><strong>{CLASS_NAME[selected]}</strong> : {signedBb(result.shoveEv[selected], 2)} par rapport à passer.</>}
              </p>
            </>
          ) : (
            <div className="loading" role="status">
              <span className="spinner" aria-hidden /> Calcul…
            </div>
          )}
        </Card>
        {result && (
          <Card title="Les mains qui te paient" note="Sa meilleure réponse si tu joues cette range.">
            <RangeGrid label="Range de paiement adverse" layers={answer} />
          </Card>
        )}
      </div>
      <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
        <Card title="La situation">
          <div className="grid" style={{ "--min": "130px", "--gap": "var(--s3)" } as React.CSSProperties}>
            <NumberField title="Son ouverture" value={spot.size} min={1.5} max={10} unit="bb" onChange={(size) => change({ size })} />
            <NumberField title="Tapis effectif" value={spot.stack} min={5} max={60} unit="bb" onChange={(stack) => change({ stack })} />
          </div>
          <div className="picker__line">
            <span className="picker__title">Tu es</span>
            <Segmented
              label="Ta place"
              value={spot.seat}
              options={[
                { value: "bb", label: "Grosse blinde" },
                { value: "sb", label: "Petite blinde" },
                { value: "autre", label: "Ailleurs" },
              ]}
              onChange={(seat: Seat) => change({ seat })}
            />
          </div>
          <div className="picker__line">
            <span className="picker__title">Ante de grosse blinde</span>
            <Segmented
              label="Ante de grosse blinde"
              value={spot.ante ? "oui" : "non"}
              options={[
                { value: "oui", label: "Oui" },
                { value: "non", label: "Non" },
              ]}
              onChange={(value) => change({ ante: value === "oui" })}
            />
          </div>
        </Card>
        <Card title="Son ouverture">
          <RangeEditor label="Il ouvre avec" value={spot.opening} onChange={(opening) => change({ opening })} color="var(--a-raise)" grid={false} />
          <p className="small muted">Bouton : 40 à 50 % des mains. Cutoff : 25 à 30 %. Premier de parole : 12 à 18 %.</p>
        </Card>
        <Card tight>
          <p className="small soft">
            La sur-relance à tapis est l'arme des tapis de <strong>15 à 25 bb</strong> : assez pour faire abandonner, pas assez pour jouer le flop. Contre quelqu'un qui n'abandonne jamais, retire les mains faibles.
          </p>
        </Card>
      </div>
    </div>
  );
}

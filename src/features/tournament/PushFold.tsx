/** Tapis ou passe : équilibre calculé pour les tapis exacts de la table, avec ou sans ICM. */
import { useMemo, useState } from "react";
import { Copy, Target } from "lucide-react";
import { CLASS_NAME } from "../../core/combos";
import { positionsFor, POSITION_LABEL, type Position } from "../../core/hand/positions";
import { formatClassRange } from "../../core/range";
import type { PushFoldInput, PushFoldResult } from "../../core/nash/pushfold";
import { useStore } from "../../data/store";
import { useTask } from "../../workers/useTask";
import { Button, LinkButton } from "../../ui/Button";
import { NumberField, NumberInput, Segmented, Slider, Switch } from "../../ui/Fields";
import { bb, share, signedBb, signedNumber } from "../../ui/format";
import { Alert, Card } from "../../ui/Layout";
import { Term } from "../../ui/Popover";
import { ACTION_COLOR, RangeGrid, RangeLegend } from "../../ui/poker/RangeGrid";
import { toast } from "../../ui/toast";
import { Payouts, PAYOUT_PRESETS } from "./Payouts";
import { pushSpot, pushView, type Ante, type PushSpot, type PushView } from "./request";

const toggle = (text: string) => () =>
  void navigator.clipboard.writeText(text).then(
    () => toast("Range copiée."),
    () => toast("Copie refusée par le navigateur.", "neg"),
  );

/** Moins de passages quand l'ICM multiplie les calculs : la précision reste sous 0,01 % des prix. */
const passes = (players: number, icm: boolean) => (!icm ? 600 : players > 6 ? 120 : players > 4 ? 200 : 400);

function inputOf({ players, stack, stacks, ante, payouts }: PushSpot): PushFoldInput {
  const total = payouts?.reduce((sum, prize) => sum + prize, 0) ?? 0;
  return {
    stacks: stacks ?? Array<number>(players).fill(stack),
    ...(ante === "bb" ? { bigBlindAnte: 1 } : ante === "joueur" ? { ante: 0.125 } : {}),
    // Prix ramenés à 100 : l'EV se lit en pourcentage de ce qui reste à gagner.
    ...(payouts && total > 0 ? { payouts: payouts.map((prize) => (prize / total) * 100) } : {}),
    iterations: passes(players, payouts !== null),
  };
}

function Settings({ spot }: { spot: PushSpot }) {
  const change = (changes: Partial<PushSpot>) => pushSpot.set((previous) => ({ ...previous, ...changes }));
  const order = positionsFor(spot.players);
  const setPlayers = (players: number) =>
    change({ players, stacks: spot.stacks && Array.from({ length: players }, (_, i) => spot.stacks![spot.stacks!.length - players + i] ?? spot.stack) });
  return (
    <Card title="La table">
      <div className="picker__line">
        <span className="picker__title">Joueurs encore en jeu</span>
        <Segmented label="Joueurs" value={String(spot.players)} options={[2, 3, 4, 5, 6, 7, 8, 9].map((count) => ({ value: String(count), label: String(count) }))} onChange={(value) => setPlayers(Number(value))} />
      </div>
      {spot.stacks ? (
        <div className="seats">
          {order.map((position, i) => (
            <label key={position} className="seats__line">
              <span className="small" title={POSITION_LABEL[position]}>
                {position}
              </span>
              <NumberInput label={`Tapis : ${POSITION_LABEL[position]}`} value={spot.stacks![i]} min={1} max={100} unit="bb" onChange={(value) => change({ stacks: spot.stacks!.map((stack, j) => (j === i ? value : stack)) })} />
            </label>
          ))}
        </div>
      ) : (
        <>
          <NumberField title="Tapis de chacun" value={spot.stack} min={1} max={40} unit="bb" onChange={(stack) => change({ stack })} />
          <Slider label="Tapis de chacun" value={Math.min(25, spot.stack)} min={2} max={25} step={0.5} text={bb(spot.stack)} onChange={(stack) => change({ stack })} />
        </>
      )}
      <Switch label="Régler chaque tapis" checked={spot.stacks !== null} onChange={(on) => change({ stacks: on ? Array<number>(spot.players).fill(spot.stack) : null })} />
      <div className="picker__line">
        <span className="picker__title">
          <Term word="ante">Antes</Term>
        </span>
        <Segmented
          label="Antes"
          value={spot.ante}
          options={[
            { value: "sans", label: "Aucune" },
            { value: "bb", label: "Grosse blinde (1 bb)" },
            { value: "joueur", label: "0,125 bb chacun" },
          ]}
          onChange={(ante: Ante) => change({ ante })}
        />
      </div>
      <Switch label="Tenir compte des prix (ICM)" hint="Près des places payées, perdre coûte plus que gagner ne rapporte." checked={spot.payouts !== null} onChange={(on) => change({ payouts: on ? PAYOUT_PRESETS[1].payouts : null })} />
      {spot.payouts && <Payouts value={spot.payouts} max={spot.players} onChange={(payouts) => change({ payouts })} />}
    </Card>
  );
}

/** Vue d'ensemble : chaque ligne est un joueur qui pousse, chaque colonne un joueur qui peut payer. */
function Overview({ result, order, view, onView }: { result: PushFoldResult; order: readonly Position[]; view: PushView; onView: (view: PushView) => void }) {
  return (
    <div className="table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th scope="col">Position</th>
            <th scope="col" className="r">
              Pousse
            </th>
            {order.slice(1).map((position) => (
              <th key={position} scope="col" className="r">
                {position} paie
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {order.slice(0, -1).map((position, i) => (
            <tr key={position}>
              <th scope="row">{position}</th>
              <td className="r">
                <button type="button" className="figure" aria-pressed={view.kind === "pousser" && view.hero === i} onClick={() => onView({ kind: "pousser", hero: i, villain: 0 })}>
                  {share(result.pushFraction[i])}
                </button>
              </td>
              {order.slice(1).map((_, k) => {
                const j = k + 1;
                return (
                  <td key={j} className="r">
                    {j > i && (
                      <button type="button" className="figure" aria-pressed={view.kind === "payer" && view.hero === j && view.villain === i} onClick={() => onView({ kind: "payer", hero: j, villain: i })}>
                        {share(result.callFraction[i][j])}
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function PushFold() {
  const spot = useStore(pushSpot);
  const input = useMemo(() => inputOf(spot), [spot]);
  const { done, busy, failed } = useTask("pushfold", input, 250);
  const view = useStore(pushView);
  const setView = pushView.set;
  const [selected, setSelected] = useState<number | null>(null);

  // Le résultat affiché et les positions doivent parler de la même table.
  const order = positionsFor(done?.input.stacks.length ?? spot.players);
  const last = order.length - 1;
  const hero = view.kind === "pousser" ? Math.min(view.hero, last - 1) : Math.min(Math.max(1, view.hero), last);
  const villain = Math.min(view.villain, hero - 1);
  const result = done?.output;
  const pushing = view.kind === "pousser";
  const range = result && (pushing ? result.push[hero] : result.call[villain][hero]);
  const ev = result && (pushing ? result.pushEv[hero] : result.callEv[villain][hero]);
  const layers = useMemo(() => (range ? [{ id: "tapis", label: pushing ? "Tapis" : "Payer", color: ACTION_COLOR[pushing ? "allin" : "call"], weights: range }] : []), [range, pushing]);
  const gain = (value: number) => (result?.unit === "bb" ? signedBb(value, 2) : `${signedNumber(value, 2)} % des prix`);
  const option = (position: Position, index: number) => ({ value: String(index), label: position });

  return (
    <div className="split split--controls">
      <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
        <Card
          title={pushing ? `Tout le monde a passé : ${POSITION_LABEL[order[hero]].toLowerCase()}` : `${POSITION_LABEL[order[hero]]} face au tapis de ${order[villain]}`}
          action={busy ? <span className="spinner" role="status" aria-label="Calcul en cours" /> : undefined}
        >
          <div className="row" style={{ "--gap": "var(--s3) var(--s4)" } as React.CSSProperties}>
            <Segmented
              label="Action"
              value={view.kind}
              options={[
                { value: "pousser", label: "Faire tapis" },
                { value: "payer", label: "Payer un tapis" },
              ]}
              onChange={(kind) => setView(kind === "pousser" ? { kind, hero: Math.min(hero, last - 1), villain: 0 } : { kind, hero: last, villain: Math.max(0, last - 2) })}
            />
            <Segmented
              label="Ta position"
              value={String(hero)}
              options={order.map(option).filter((_, i) => (pushing ? i < last : i > 0))}
              onChange={(value) => setView({ ...view, hero: Number(value), villain: Math.min(view.villain, Number(value) - 1) })}
            />
            {!pushing && hero > 1 && <Segmented label="Tapis de" value={String(villain)} options={order.map(option).slice(0, hero)} onChange={(value) => setView({ ...view, villain: Number(value) })} />}
          </div>
          {failed && <Alert tone="neg">Le calcul a échoué. Change un tapis pour le relancer.</Alert>}
          {range && ev ? (
            <>
              <RangeGrid label={pushing ? "Range de tapis" : "Range de paiement"} layers={layers} selected={selected} onSelect={setSelected} />
              <RangeLegend layers={layers} />
              <div className="row row--between">
                <p className="small" aria-live="polite">
                  {selected === null ? <span className="muted">Touche une main pour voir ce qu'elle rapporte.</span> : <><strong>{CLASS_NAME[selected]}</strong> : {gain(ev[selected])} par rapport à passer.</>}
                </p>
                <Button size="sm" variant="ghost" icon={Copy} onClick={toggle(formatClassRange(range))}>
                  Copier la range
                </Button>
              </div>
            </>
          ) : (
            !failed && (
              <div className="loading" role="status">
                <span className="spinner" aria-hidden /> Calcul de l'équilibre…
              </div>
            )
          )}
        </Card>
        {result && (
          <Card title="Toutes les positions" note="Part des mains jouées à l'équilibre. Touche un chiffre pour voir la range." flush>
            <Overview result={result} order={order} view={{ ...view, hero, villain }} onView={setView} />
          </Card>
        )}
      </div>
      <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
        <Settings spot={spot} />
        <Card tight>
          <p className="small soft">
            Valable quand on joue <strong>tapis ou passe</strong> : jusqu'à 10 à 12 bb environ. Au-delà, ouvrir petit rapporte davantage. Un seul joueur paie à la fois dans le calcul, l'écart est minime.
          </p>
          <div>
            <LinkButton size="sm" icon={Target} to="entrainement/tapis">
              S'entraîner au tapis ou passe
            </LinkButton>
          </div>
        </Card>
      </div>
    </div>
  );
}

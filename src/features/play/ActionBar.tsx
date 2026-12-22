import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Eye } from "lucide-react";
import type { GameFormat } from "../../core/hand/types";
import type { LiveHand } from "../../core/table/live";
import { Button, LinkButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { NumberInput, Slider } from "../../ui/Fields";
import { bb, signedBb } from "../../ui/format";
import { useKeys } from "../../ui/useKeys";
import { act, nextHand, type GameView } from "./game";

interface Preset {
  label: string;
  to: number;
}

const round = (value: number) => Math.round(value * 10) / 10;

/** Tailles proposées : multiples avant le flop et pour une relance, part du pot pour une mise. */
function presetsFor(live: LiveHand, format: GameFormat): Preset[] {
  const { minTo, maxTo, toCall } = live.legal();
  const { currentBet, pot, street } = live.state;
  const list: Preset[] = [];
  if (street === "preflop" && currentBet <= 1) {
    const limpers = Math.max(0, Math.round(pot - 1.5 - live.hand.ante * live.hand.players.length));
    const open = format === "cash" ? 2.5 : format === "spin" ? 2 : 2.2;
    for (const size of [open, 3, 4]) list.push({ label: `${bb(size + limpers)}`, to: size + limpers });
  } else if (currentBet > 0) {
    for (const times of street === "preflop" ? [3, 4] : [2.5, 3.5]) list.push({ label: `× ${String(times).replace(".", ",")}`, to: round(currentBet * times) });
    list.push({ label: "Pot", to: round(currentBet + pot + toCall) });
  } else for (const [label, part] of [["1/3", 1 / 3], ["1/2", 0.5], ["3/4", 0.75], ["Pot", 1]] as const) list.push({ label, to: round(pot * part) });
  const seen = new Set<number>();
  const kept = list.filter(({ to }) => to >= minTo && to < maxTo * 0.92 && !seen.has(to) && seen.add(to));
  return [...kept, { label: "Tapis", to: maxTo }];
}

function HeroTurn({ view }: { view: GameView }) {
  const { live } = view.dealt;
  const legal = live.legal();
  const { currentBet } = live.state;
  const presets = useMemo(() => (legal.canRaise ? presetsFor(live, live.hand.format) : []), [live, view.tick]);
  const [to, setTo] = useState(0);
  useEffect(() => setTo(presets[presets.length > 2 ? 1 : 0]?.to ?? 0), [presets]);

  const size = Math.min(legal.maxTo, Math.max(legal.minTo, to));
  const allIn = size >= legal.maxTo - 0.005;
  const raise = () => legal.canRaise && act(currentBet > 0 ? "raise" : "bet", size);
  const call = () => act(legal.canCheck ? "check" : "call");
  const fold = () => !legal.canCheck && act("fold");
  useKeys({
    f: fold,
    p: fold,
    c: call,
    r: raise,
    ArrowUp: () => setTo(Math.min(legal.maxTo, size + 0.5)),
    ArrowDown: () => setTo(Math.max(legal.minTo, size - 0.5)),
    ...Object.fromEntries(presets.map((preset, i) => [String(i + 1), () => setTo(preset.to)])),
  });
  const callAll = legal.toCall >= live.state.stacks[live.hand.hero] - 0.005;

  return (
    <div className="actions">
      {legal.canRaise && (
        <div className="actions__size">
          <div className="row" style={{ "--gap": "6px" } as React.CSSProperties}>
            {presets.map((preset) => (
              <button key={preset.label} type="button" className="chip" aria-pressed={Math.abs(size - preset.to) < 0.005} onClick={() => setTo(preset.to)}>
                {preset.label}
              </button>
            ))}
          </div>
          <Slider label="Montant de la mise" min={legal.minTo} max={legal.maxTo} step={0.1} value={size} onChange={setTo} text={bb(size)} />
          <NumberInput label="Montant de la mise" value={size} min={legal.minTo} max={legal.maxTo} unit="bb" className="actions__amount" onChange={setTo} />
        </div>
      )}
      <div className="actions__main">
        {!legal.canCheck && (
          <button type="button" className="act act--fold" onClick={fold}>
            Passer <kbd aria-hidden>F</kbd>
          </button>
        )}
        <button type="button" className="act act--call" onClick={call}>
          {legal.canCheck ? "Checker" : `${callAll ? "Tapis pour" : "Suivre"} ${bb(legal.toCall)}`} <kbd aria-hidden>C</kbd>
        </button>
        {legal.canRaise && (
          <button type="button" className={cx("act", allIn ? "act--allin" : "act--raise")} onClick={raise}>
            {allIn ? `Tapis ${bb(size)}` : `${currentBet > 0 ? "Relancer à" : "Miser"} ${bb(size)}`} <kbd aria-hidden>R</kbd>
          </button>
        )}
      </div>
    </div>
  );
}

/** Bas de table : décision du joueur, attente, ou fin de main. */
export function ActionBar({ view }: { view: GameView }) {
  const { live } = view.dealt;
  const { hand } = live;
  const folded = live.state.folded[hand.hero];
  const waiting = !view.over && live.toAct !== hand.hero;
  const canSkip = !view.session.finished && (view.over || (waiting && folded));
  useKeys({ Enter: nextHand, " ": nextHand }, canSkip);

  if (!waiting && !view.over) return <HeroTurn key={view.tick} view={view} />;
  const net = hand.net[hand.hero];
  return (
    <div className="actions actions--rest" role="status">
      {view.over ? (
        <p className="actions__result">
          {net > 0.005 ? "Main gagnée" : net < -0.005 ? (folded ? "Main passée" : "Main perdue") : "Main sans perte"}{" "}
          <strong className={net > 0.005 ? "pos num" : net < -0.005 ? "neg num" : "num"}>{signedBb(net)}</strong>
        </p>
      ) : (
        <p className="soft">{folded ? "Tu as passé. Les autres finissent la main." : live.toAct >= 0 ? `${hand.players[live.toAct].name} réfléchit…` : "Les cartes tombent…"}</p>
      )}
      <div className="row">
        {view.over && (
          <LinkButton to={`mains/${hand.id}`} icon={Eye}>
            Revoir la main
          </LinkButton>
        )}
        {canSkip && (
          <Button variant="primary" size="lg" iconEnd={ArrowRight} onClick={nextHand}>
            Main suivante
          </Button>
        )}
      </div>
    </div>
  );
}

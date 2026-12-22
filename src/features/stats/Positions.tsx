import { useCallback, useMemo, useState } from "react";
import { href, navigate } from "../../app/router";
import { decisionScore } from "../../core/analysis/leaks";
import { CLASS_NAME } from "../../core/combos";
import { POSITION_LABEL } from "../../core/hand/positions";
import { byHandClass, byPosition } from "../../core/stats/aggregate";
import { statById } from "../../core/stats/facts";
import { DivergingBars } from "../../ui/charts/Bars";
import { LinkButton } from "../../ui/Button";
import { cx } from "../../ui/cx";
import { fmt, pct, plural, signedBb } from "../../ui/format";
import { Card } from "../../ui/Layout";
import { RangeGrid, type RangeLayer } from "../../ui/poker/RangeGrid";
import { Term } from "../../ui/Popover";
import type { Scope } from "./scope";

const SHOWN = [
  { id: "vpip", word: "VPIP", column: "r" },
  { id: "pfr", word: "PFR", column: "r" },
  { id: "threeBet", word: "3-bet", column: "r only-wide" },
] as const;

export function Positions({ scope }: { scope: Scope }) {
  const { rows, decisions } = scope;
  const summaries = useMemo(() => byPosition(rows), [rows]);
  const positions = useMemo(
    () => summaries.map((item) => ({ ...item, score: decisionScore(decisions.filter((decision) => decision.position === item.position)) })),
    [summaries, decisions],
  );
  const classes = useMemo(() => byHandClass(rows), [rows]);
  const [selected, setSelected] = useState<number | null>(null);
  const layers = useMemo<RangeLayer[]>(() => {
    const max = Math.max(1, ...classes.map((item) => Math.abs(item.net)));
    // Racine carrée : les petites mains restent visibles à côté des as.
    const part = (sign: number) => classes.map((item) => (item.net * sign > 0.005 ? Math.max(0.12, Math.sqrt(Math.abs(item.net) / max)) : 0));
    return [
      { id: "gain", label: "Gagnante", color: "var(--up)", weights: part(1) },
      { id: "perte", label: "Perdante", color: "var(--down)", weights: part(-1) },
    ];
  }, [classes]);
  const note = useCallback((id: number) => (classes[id].hands ? `${signedBb(classes[id].net)} en ${plural(classes[id].hands, "main")}` : "Jamais reçue"), [classes]);
  const chosen = selected === null ? null : classes[selected];
  const link = (extra: string) => `mains?vue=toutes&source=${scope.source}${scope.format ? `&format=${scope.format}` : ""}&${extra}`;

  return (
    <div className="split split--even">
      <Card title="Résultat par position" note="En grosses blindes pour 100 mains. Les blindes perdent presque toujours : l'objectif est d'y perdre peu.">
        <DivergingBars
          label="Gain par position"
          items={positions.map((item) => ({ id: item.position, label: item.position, value: item.winRate, detail: `${POSITION_LABEL[item.position]} : ${signedBb(item.winRate)} pour 100 mains, sur ${plural(item.hands, "main")}` }))}
          format={(value) => signedBb(value, 0)}
        />
        <div className="table-scroll">
          <table className="table table--dense">
            <thead>
              <tr>
                <th scope="col">Position</th>
                <th scope="col" className="r">Mains</th>
                {SHOWN.map((item) => (
                  <th key={item.id} scope="col" className={item.column}>
                    <Term word={item.word}>{item.word}</Term>
                  </th>
                ))}
                <th scope="col" className="r">Décisions</th>
              </tr>
            </thead>
            <tbody>
              {positions.map((item) => (
                <tr key={item.position} className="clickable" onClick={() => navigate(link(`position=${item.position}`))}>
                  <td>
                    <a className="strong" href={href(link(`position=${item.position}`))} onClick={(event) => event.stopPropagation()} title={POSITION_LABEL[item.position]}>
                      {item.position}
                    </a>
                  </td>
                  <td className="r">{fmt(item.hands, 0)}</td>
                  {SHOWN.map((shown) => {
                    const { value, sample } = statById(shown.id).read(item.counters);
                    return (
                      <td key={shown.id} className={cx(shown.column, sample < 50 && "muted")}>
                        {sample ? pct(value) : "—"}
                      </td>
                    );
                  })}
                  <td className="r">{item.score === null ? "—" : `${fmt(item.score, 0)}/100`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted">En gris : moins de 50 occasions, chiffre peu fiable.</p>
      </Card>

      <Card title="Résultat par main de départ" note="Plus la case est remplie, plus la main a compté. Touche une case pour le détail.">
        <RangeGrid label="Gain ou perte par main de départ" layers={layers} note={note} selected={selected} onSelect={setSelected} />
        <ul className="legend">
          {layers.map((layer) => (
            <li key={layer.id}>
              <span className="legend__key" style={{ background: layer.color }} aria-hidden /> {layer.label}
            </li>
          ))}
        </ul>
        {chosen && (
          <div className="row row--between" aria-live="polite">
            <span>
              <strong>{CLASS_NAME[chosen.handClass]}</strong> : {note(chosen.handClass)}
            </span>
            {chosen.hands > 0 && (
              <LinkButton size="sm" to={link(`main=${chosen.handClass}`)}>
                Voir ces mains
              </LinkButton>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

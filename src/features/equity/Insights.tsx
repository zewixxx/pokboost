/** Lecture d'un duel de ranges : qui est devant, qui a les mains fortes, quelles cartes changent tout. */
import { useMemo } from "react";
import { cardName, SUIT_SYMBOL, SUITS, type Card } from "../../core/cards";
import type { EquityResult } from "../../core/equity";
import { CATEGORY_LABEL } from "../../core/evaluator";
import { LineChart } from "../../ui/charts/LineChart";
import { cx } from "../../ui/cx";
import { pct, share, signedNumber } from "../../ui/format";
import { Alert, Card as Panel, Stat } from "../../ui/Layout";
import { rankText } from "../../ui/poker/Cards";
import { Term } from "../../ui/Popover";

/** Au-dessus de cette équité, une main veut jouer un gros pot. */
const STRONG = 0.8;
const STEPS = 50;

interface Spread {
  /** Équité de la range, de la meilleure main à la moins bonne. */
  curve: number[];
  strong: number;
}

function spreadOf(equity: Float32Array, range: Float32Array): Spread {
  const hands: [number, number][] = [];
  let total = 0;
  for (let combo = 0; combo < equity.length; combo++) {
    if (Number.isNaN(equity[combo]) || !(range[combo] > 0)) continue;
    hands.push([equity[combo], range[combo]]);
    total += range[combo];
  }
  hands.sort((a, b) => b[0] - a[0]);
  const curve: number[] = [];
  let seen = 0;
  let index = 0;
  for (let step = 0; step <= STEPS; step++) {
    const target = (step / STEPS) * total;
    while (index < hands.length - 1 && seen + hands[index][1] < target) seen += hands[index++][1];
    curve.push(hands[index]?.[0] ?? 0);
  }
  const strong = hands.reduce((sum, [value, weight]) => sum + (value >= STRONG ? weight : 0), 0);
  return { curve, strong: total ? strong / total : 0 };
}

interface InsightsProps {
  result: EquityResult;
  ranges: Float32Array[];
  board: readonly Card[];
  names: readonly string[];
  colors: readonly string[];
}

export function Insights({ result, ranges, board, names, colors }: InsightsProps) {
  const { byCombo, byNextCard, categories } = result;
  const spreads = useMemo(() => byCombo?.map((equity, i) => spreadOf(equity, ranges[i])), [byCombo, ranges]);
  const wide = spreads && ranges.every((range) => range.reduce((count, weight) => count + (weight > 0 ? 1 : 0), 0) > 12);

  return (
    <>
      {wide && (
        <Panel title="Distribution de l'équité" note="Chaque range est classée de sa meilleure main à sa moins bonne. La courbe la plus haute à gauche est celle qui a le plus de mains très fortes.">
          <div className="stats">
            <Stat label={<Term word="avantage de range">Avantage de range</Term>} value={Math.abs(result.equity[0] - 0.5) < 0.015 ? "Équilibré" : names[result.equity[0] > 0.5 ? 0 : 1]} note={`${share(Math.max(...result.equity), 1)} d'équité moyenne`} />
            <Stat
              label={<Term word="avantage de nuts">Mains très fortes</Term>}
              value={Math.abs(spreads[0].strong - spreads[1].strong) < 0.02 ? "Équilibré" : names[spreads[0].strong > spreads[1].strong ? 0 : 1]}
              note={`${names[0]} : ${share(spreads[0].strong)}, ${names[1]} : ${share(spreads[1].strong)} (équité d'au moins 80 %)`}
            />
          </div>
          <LineChart
            label="Équité selon le rang de la main dans la range"
            series={spreads.map((spread, i) => ({ id: String(i), label: names[i], color: colors[i], values: spread.curve.map((value) => value * 100) }))}
            x={(i) => (i === 0 ? "Meilleure main" : `À ${fmtRank(i)} de la range`)}
            xTicks={[
              { index: 0, label: "Meilleures mains" },
              { index: STEPS, label: "Moins bonnes" },
            ]}
            format={(value) => pct(value)}
            reference={{ value: 50, label: "50 %" }}
          />
          {board.length >= 3 && <Reading result={result} spreads={spreads} names={names} />}
        </Panel>
      )}
      {byNextCard && <NextCard byNextCard={byNextCard} equity={result.equity[0]} name={names[0]} street={board.length === 3 ? "turn" : "river"} />}
      {categories && <Categories categories={categories} names={names} colors={colors} done={board.length === 5} />}
    </>
  );
}

const fmtRank = (step: number) => share(step / STEPS);

/** Traduit les deux avantages en plan de jeu. */
function Reading({ result, spreads, names }: { result: EquityResult; spreads: Spread[]; names: readonly string[] }) {
  const lead = result.equity[0] - 0.5;
  const nuts = spreads[0].strong - spreads[1].strong;
  const ahead = names[lead > 0 ? 0 : 1];
  const strong = names[nuts > 0 ? 0 : 1];
  const text =
    Math.abs(lead) < 0.015 && Math.abs(nuts) < 0.02
      ? "Board neutre : personne n'a de raison de miser souvent. Les mises se choisissent main par main."
      : Math.abs(nuts) < 0.02
        ? `${ahead} est devant en moyenne, sans avoir plus de mains très fortes : petites mises, souvent.`
        : Math.sign(lead) === Math.sign(nuts)
          ? `${ahead} a l'avantage moyen et les mains les plus fortes : ce joueur peut miser souvent, et plus gros.`
          : `${ahead} est devant en moyenne, mais ${strong} a plus de mains très fortes : prudence avec les grosses mises.`;
  return <Alert title="Ce que ça change">{text}</Alert>;
}

function NextCard({ byNextCard, equity, name, street }: { byNextCard: Float32Array; equity: number; name: string; street: string }) {
  const changes = [...byNextCard].flatMap((value, card) => (Number.isNaN(value) ? [] : [{ card, change: (value - equity) * 100, value }]));
  const span = Math.max(4, ...changes.map((item) => Math.abs(item.change)));
  const byCard = new Map(changes.map((item) => [item.card, item]));
  return (
    <Panel title={`La ${street} qui change tout`} note={`Effet de chaque carte sur l'équité de ${name}, en points. Bleu : elle l'aide. Orange : elle lui nuit.`}>
      <div className="heat" role="img" aria-label={`Meilleures cartes pour ${name} : ${[...changes].sort((a, b) => b.change - a.change).slice(0, 3).map((item) => cardName(item.card)).join(", ")}`}>
        {[...SUITS].flatMap((_, suit) =>
          Array.from({ length: 13 }, (_, i) => {
            const card = (12 - i) * 4 + suit;
            const item = byCard.get(card);
            const strength = item ? Math.min(1, Math.abs(item.change) / span) : 0;
            return (
              <span
                key={card}
                className={cx("heat__cell", !item && "heat__cell--out")}
                style={item ? { background: `color-mix(in oklab, ${item.change >= 0 ? "var(--up)" : "var(--down)"} ${Math.round(strength * 78)}%, var(--surface-3))` } : undefined}
                title={item ? `${cardName(card)} : ${share(item.value, 1)} (${signedNumber(item.change, 1)})` : `${cardName(card)} : déjà visible`}
              >
                {rankText(card)}
                {SUIT_SYMBOL[suit]}
              </span>
            );
          }),
        )}
      </div>
    </Panel>
  );
}

function Categories({ categories, names, colors, done }: { categories: number[][]; names: readonly string[]; colors: readonly string[]; done: boolean }) {
  const lines = CATEGORY_LABEL.map((label, id) => ({ label, id, values: categories.map((list) => list[id] ?? 0) }))
    .filter((line) => line.values.some((value) => value > 0.0005))
    .reverse();
  const max = Math.max(...lines.flatMap((line) => line.values));
  return (
    <Panel title={done ? "Mains faites" : "Mains à la river"} note="À quelle fréquence chaque joueur finit avec chaque main.">
      <ul className="legend">
        {names.slice(0, categories.length).map((name, i) => (
          <li key={name}>
            <span className="legend__key" style={{ background: colors[i] }} aria-hidden /> {name}
          </li>
        ))}
      </ul>
      <table className="table cats">
        <thead className="sr-only">
          <tr>
            <th scope="col">Main</th>
            {names.slice(0, categories.length).map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id}>
              <th scope="row">{line.label}</th>
              {line.values.map((value, i) => (
                <td key={i}>
                  <span className="cats__cell">
                    <span className="cats__track" aria-hidden>
                      <span style={{ width: `${(value / max) * 100}%`, background: colors[i] }} />
                    </span>
                    <span className="num small">{share(value, 1)}</span>
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

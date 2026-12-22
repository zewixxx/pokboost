/** Réponses de la barre Boost : calculées sur l'appareil par le même moteur que les écrans. */
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { chancesOf, chartsForQuestion, mainAction, priceOf } from "../core/ask/answers";
import type { Question } from "../core/ask/understand";
import { cardsLabel, parseCards } from "../core/cards";
import { CLASS_NAME } from "../core/combos";
import { POSITION_LABEL, positionsFor } from "../core/hand/positions";
import { comboCount, comboToClass, parseRange, rangeFraction } from "../core/range";
import { ACTION_LABEL, chartOptions, describeChart } from "../core/training/preflop";
import { useSettings } from "../data/settings";
import { playersFor } from "../features/tournament/request";
import { cx } from "../ui/cx";
import { fmt, plural, share, signedBb } from "../ui/format";
import { ACTION_COLOR, RangeGrid, ShareBar, type ActionColor } from "../ui/poker/RangeGrid";
import { useTask } from "../workers/useTask";

type Of<K extends Question["kind"]> = { question: Extract<Question, { kind: K }> };

const COLORS = ["var(--g1)", "var(--g2)", "var(--g3)", "var(--a-allin)"];
/** « AK » quand la main peut être assortie ou non, « AKs » quand c'est précisé. */
const names = (hands: readonly number[]) => (hands.length > 1 ? CLASS_NAME[hands[0]].slice(0, 2) : CLASS_NAME[hands[0]]);
/** « AhKh » s'affiche A♥K♥ ; une range garde sa notation. */
const sideLabel = (side: string) => (side === "random" ? "Main au hasard" : /^(?:[2-9TJQKA][shdc]){2}$/.test(side) ? cardsLabel(parseCards(side)) : side);

/** Un grand chiffre et ce qu'il veut dire. */
function Figure({ value, children, color, hot }: { value: ReactNode; children: ReactNode; color?: string; hot?: boolean }) {
  return (
    <div className={cx("reply__figure", hot && "reply__figure--hot")}>
      <span className="reply__value num">{value}</span>
      <span className="reply__label">
        {color && <span className="legend__key" style={{ background: color }} aria-hidden />}
        {children}
      </span>
    </div>
  );
}

function Equity({ question }: Of<"equite">) {
  const request = useMemo(() => ({ ranges: question.sides.map((side) => parseRange(side).range), board: question.board, samples: 150_000 }), [question]);
  const { done, busy, failed } = useTask("equity", request, 60);
  const result = done?.output;
  if (failed || (done && !busy && !result)) return <p className="reply__note">Ces mains ne peuvent pas exister ensemble : une carte est en double.</p>;
  return (
    <>
      <div className="reply__figures">
        {question.sides.map((side, i) => (
          <Figure key={i} value={result ? share(result.equity[i], 1) : "…"} color={COLORS[i]}>
            {sideLabel(side)}
          </Figure>
        ))}
      </div>
      <div className="reply__bar" aria-hidden>
        {question.sides.map((_, i) => (
          <span key={i} style={{ flexGrow: result ? result.equity[i] : 1, background: COLORS[i] }} />
        ))}
      </div>
      <p className="reply__note">
        {question.board.length ? `Sur ${cardsLabel(question.board)}. ` : "Avant le flop. "}
        {result && (result.method === "exact" ? "Calcul exact." : `Simulation, précise à ±${fmt(Math.max(...result.stderr) * 196, 1)} point.`)}
      </p>
    </>
  );
}

function Odds({ question }: Of<"cotes">) {
  const { needed, ratio, defence, bluff } = priceOf(question.pot, question.bet);
  return (
    <>
      <div className="reply__figures">
        <Figure value={share(needed, 1)} hot>
          d'équité pour payer
        </Figure>
        <Figure value={`${fmt(ratio)} : 1`}>cote du pot</Figure>
        <Figure value={share(defence)}>de ta range à défendre</Figure>
      </div>
      <p className="reply__note">
        {question.relative ? `Mise de ${share(question.bet)} du pot.` : `Pot de ${fmt(question.pot, 2)}, mise de ${fmt(question.bet, 2)}.`} Un bluff de cette taille doit faire passer {share(bluff)} du temps.
      </p>
    </>
  );
}

function Outs({ question: { outs, toCome } }: Of<"outs">) {
  const { next, byRiver, last } = chancesOf(outs);
  return (
    <>
      <div className="reply__figures">
        {toCome === 2 && (
          <Figure value={share(byRiver, 1)} hot>
            de toucher d'ici la river
          </Figure>
        )}
        <Figure value={share(toCome === 2 ? next : last, 1)} hot={toCome === 1}>
          à la prochaine carte
        </Figure>
      </div>
      <p className="reply__note">
        De tête : {toCome === 2 ? `${outs} × 4 = ${outs * 4} % sur deux cartes, ` : ""}
        {outs} × 2 = {outs * 2} % sur une carte.
      </p>
    </>
  );
}

interface SeatPlay {
  label: string;
  text: string;
  action: ActionColor;
}

/** Une case par position : la main y est jouée ou non, et comment. Assortie et dépareillée ont leur ligne quand leur jeu diffère. */
function Seats({ hands, playOf }: { hands: readonly number[]; playOf: (hand: number) => SeatPlay[] }) {
  const lines = hands.map((hand) => ({ hand, seats: playOf(hand) }));
  const same = lines.every(({ seats }) => JSON.stringify(seats) === JSON.stringify(lines[0].seats));
  return (same ? lines.slice(0, 1) : lines).map(({ hand, seats }) => (
    <div key={hand} className="reply__line">
      {!same && <strong>{CLASS_NAME[hand]}</strong>}
      <ul className="reply__seats">
        {seats.map(({ label, text, action }) => (
          <li key={label} className={cx("reply__seat", action === "fold" && "reply__seat--fold")} style={{ "--seat": ACTION_COLOR[action] } as CSSProperties}>
            <span className="reply__seat-name">{label}</span>
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </div>
  ));
}

function PushFold({ question: { hands, stack, hero, villain } }: Of<"tapis">) {
  const players = playersFor(hero, villain);
  const order = positionsFor(players);
  // La grosse blinde ne pousse jamais la première : on la suppose face au tapis de la petite.
  const against = villain ?? (hero === "BB" ? "SB" : null);
  const input = useMemo(() => ({ stacks: Array<number>(players).fill(stack), bigBlindAnte: 1, iterations: 160 }), [players, stack]);
  const { done, failed } = useTask("pushfold", input, 60);
  if (failed) return <p className="reply__note">Le calcul a échoué. Change le tapis pour relancer.</p>;
  if (!done)
    return (
      <p className="reply__note" role="status">
        <span className="spinner" aria-hidden /> Calcul de l'équilibre…
      </p>
    );
  const { pushEv, callEv } = done.output;
  const note = `Équilibre de Nash à ${fmt(stack)} bb pour tous, ante de grosse blinde.`;
  if (!hero)
    return (
      <>
        <Seats hands={hands} playOf={(hand) => order.slice(0, -1).map((position, i) => (pushEv[i][hand] > 0 ? { label: position, text: "Tapis", action: "allin" } : { label: position, text: "Passe", action: "fold" }))} />
        <p className="reply__note">Quand personne n'est entré. {note}</p>
      </>
    );
  const seat = order.indexOf(hero);
  const values = against ? callEv[order.indexOf(against)]?.[seat] : pushEv[seat];
  if (!values) return <p className="reply__note">Situation impossible : {against} parle après {hero}.</p>;
  return (
    <>
      <div className="reply__figures">
        {hands.map((hand) => (
          <Figure key={hand} value={values[hand] > 0 ? (against ? "Paie" : "Tapis") : "Passe"} hot={values[hand] > 0}>
            {CLASS_NAME[hand]} : {signedBb(values[hand], 2)} par rapport à passer
          </Figure>
        ))}
      </div>
      <p className="reply__note">
        {against ? `Face au tapis de ${against}. ` : "Personne n'est entré avant toi. "}
        {note}
      </p>
    </>
  );
}

function Preflop({ question }: Of<"preflop">) {
  const { game } = useSettings();
  const charts = chartsForQuestion(question, game);
  if (charts.length === 0) return <p className="reply__note">Pas de tableau pour cette situation. Essaie une autre position.</p>;
  if (!question.hero)
    return (
      <>
        <Seats
          hands={question.hands}
          playOf={(hand) =>
            charts.map(({ position, chart }) => {
              const { action, frequency } = mainAction(chart, hand);
              return { label: position, text: action === "fold" ? "Passe" : `${ACTION_LABEL[action]}${frequency < 0.95 ? ` ${share(frequency)}` : ""}`, action };
            })
          }
        />
        <p className="reply__note">Quand tout le monde a passé avant toi.</p>
      </>
    );
  const [{ chart, approximate }] = charts;
  return (
    <>
      {question.hands.map((hand) => (
        <div key={hand} className="reply__hand">
          <strong className="reply__value">{CLASS_NAME[hand]}</strong>
          <ShareBar items={chartOptions(chart, hand).map((option) => ({ id: option.action, label: ACTION_LABEL[option.action], color: ACTION_COLOR[option.action], part: option.frequency }))} />
        </div>
      ))}
      <p className="reply__note">
        {describeChart(chart)} Taille conseillée : {chart.sizing}.{approximate && " Tableau le plus proche de ta situation."}
      </p>
    </>
  );
}

function Range({ question: { notation } }: Of<"range">) {
  const range = useMemo(() => parseRange(notation).range, [notation]);
  const layers = useMemo(() => [{ id: "range", label: "Dans la range", color: ACTION_COLOR.raise, weights: comboToClass(range) }], [range]);
  return (
    <div className="reply__range">
      <RangeGrid label={`Range ${notation}`} layers={layers} />
      <div className="reply__figures">
        <Figure value={share(rangeFraction(range), 1)} hot>
          des mains de départ
        </Figure>
        <Figure value={fmt(comboCount(range), 0)}>combinaisons sur 1 326</Figure>
      </div>
    </div>
  );
}

function Spr({ question: { stack, pot } }: Of<"spr">) {
  const value = stack / pot;
  return (
    <>
      <div className="reply__figures">
        <Figure value={fmt(value)} hot={value < 4}>
          fois le pot dans ton tapis
        </Figure>
      </div>
      <p className="reply__note">
        {value < 4 ? "Bas : une bonne paire va souvent jusqu'au tapis." : value < 10 ? "Moyen : une paire forte mise, mais réfléchit avant le tapis." : "Haut : seules les très grosses mains jouent pour tout le tapis."}
      </p>
    </>
  );
}

const TITLE: { [K in Question["kind"]]: (question: Extract<Question, { kind: K }>) => string } = {
  equite: ({ sides }) => sides.map(sideLabel).join(" contre "),
  cotes: () => "Le prix de cette mise",
  outs: ({ outs }) => `Tes chances avec ${plural(outs, "out")}`,
  tapis: ({ hands, stack, hero }) => `${names(hands)} avec ${fmt(stack)} bb${hero ? `, ${POSITION_LABEL[hero].toLowerCase()}` : ""}`,
  preflop: ({ hands, hero }) => `${names(hands)} ${hero ? `: ${POSITION_LABEL[hero].toLowerCase()}` : "avant le flop"}`,
  range: () => "Ce que pèse cette range",
  spr: () => "Rapport entre tapis et pot (SPR)",
};

const BODY: { [K in Question["kind"]]: (props: Of<K>) => ReactNode } = { equite: Equity, cotes: Odds, outs: Outs, tapis: PushFold, preflop: Preflop, range: Range, spr: Spr };

/** `question` doit être mémorisée par l'appelant. */
export function Answer({ question }: { question: Question }) {
  const Body = BODY[question.kind] as (props: { question: Question }) => ReactNode;
  const title = TITLE[question.kind] as (question: Question) => string;
  return (
    <section className="reply" aria-live="polite" aria-label="Réponse">
      <h3 className="reply__title">{title(question)}</h3>
      <Body key={JSON.stringify(question)} question={question} />
    </section>
  );
}

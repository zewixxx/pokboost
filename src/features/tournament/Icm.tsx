/** ICM : ce que vaut chaque tapis en argent, un partage équitable, et la pression entre joueurs. */
import { useMemo, useState } from "react";
import { Copy, Plus, X } from "lucide-react";
import { bubbleFactor, chipChop, icm, icmDeal } from "../../core/icm/icm";
import { createStore, useStore } from "../../data/store";
import { Button } from "../../ui/Button";
import { NumberField, NumberInput, SelectField } from "../../ui/Fields";
import { fmt, money, share, signedMoney } from "../../ui/format";
import { Alert, Card, Stat } from "../../ui/Layout";
import { Term } from "../../ui/Popover";
import { toast } from "../../ui/toast";
import { Payouts } from "./Payouts";

interface IcmSpot {
  stacks: number[];
  payouts: number[];
  /** Somme gardée pour le vainqueur en cas de partage. */
  reserved: number;
}

const spotStore = createStore<IcmSpot>({ stacks: [45_000, 30_000, 15_000, 10_000], payouts: [500, 300, 200], reserved: 0 });
const MOST = 10;
const nameOf = (index: number) => `Joueur ${index + 1}`;

/** Un seul joueur décide, un seul est à tapis : trois issues, trois valeurs d'argent. */
function callNeeds(stacks: readonly number[], payouts: readonly number[], hero: number, villain: number, dead: number) {
  const risk = Math.min(stacks[hero], stacks[villain]);
  const after = (heroGain: number, villainGain: number) => {
    const next = [...stacks];
    next[hero] += heroGain;
    next[villain] += villainGain;
    return icm(next, payouts)[hero];
  };
  const fold = after(0, dead);
  const win = after(risk + dead, -risk);
  const lose = after(-risk, risk + dead);
  return { chips: risk / (2 * risk + dead), icm: win > lose ? (fold - lose) / (win - lose) : 1, fold, win, lose };
}

export function Icm() {
  const spot = useStore(spotStore);
  const change = (changes: Partial<IcmSpot>) => spotStore.set((previous) => ({ ...previous, ...changes }));
  const { stacks, reserved } = spot;
  const payouts = useMemo(() => spot.payouts.slice(0, stacks.length).sort((a, b) => b - a), [spot.payouts, stacks.length]);
  const total = stacks.reduce((sum, stack) => sum + stack, 0);
  const most = payouts.length > 1 ? payouts[0] - payouts[1] : 0;
  const kept = Math.min(reserved, most);
  const values = useMemo(() => icm(stacks, payouts), [stacks, payouts]);
  const prorata = useMemo(() => chipChop(stacks, payouts), [stacks, payouts]);
  const deal = useMemo(() => icmDeal(stacks, payouts, kept), [stacks, payouts, kept]);
  const pressure = useMemo(() => stacks.map((_, hero) => stacks.map((_, villain) => (hero === villain ? null : bubbleFactor(stacks, payouts, hero, villain)))), [stacks, payouts]);
  const strongest = Math.max(0.02, ...pressure.flat().map((cell) => cell?.riskPremium ?? 0));
  const [hero, setHero] = useState(1);
  const [villain, setVillain] = useState(0);
  const [dead, setDead] = useState(2_500);
  const me = Math.min(hero, stacks.length - 1);
  const him = villain === me || villain >= stacks.length ? (me === 0 ? 1 : 0) : villain;
  const needs = useMemo(() => callNeeds(stacks, payouts, me, him, dead), [stacks, payouts, me, him, dead]);
  const players = stacks.map((_, i) => ({ value: String(i), label: `${nameOf(i)} (${fmt(stacks[i], 0)})` }));

  const copyDeal = () =>
    void navigator.clipboard.writeText([...deal.map((amount, i) => `${nameOf(i)} (${fmt(stacks[i], 0)} jetons) : ${money(amount)}`), ...(kept > 0 ? [`À jouer pour le vainqueur : ${money(kept)}`] : [])].join("\n")).then(
      () => toast("Partage copié."),
      () => toast("Copie refusée par le navigateur.", "neg"),
    );

  return (
    <>
      <div className="split split--controls">
        <Card title="Valeur des tapis" note="En argent, si tout le monde joue aussi bien." flush>
          <div className="table-scroll">
            <table className="table table--dense">
              <thead>
                <tr>
                  <th scope="col">Joueur</th>
                  <th scope="col">Tapis</th>
                  <th scope="col" className="r only-wide">
                    Jetons
                  </th>
                  <th scope="col" className="r">
                    <Term word="ICM">Valeur ICM</Term>
                  </th>
                  <th scope="col" className="r only-wide">
                    Au prorata
                  </th>
                  <th scope="col">
                    <span className="sr-only">Retirer</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {stacks.map((stack, i) => (
                  <tr key={i}>
                    <th scope="row" className="nowrap">
                      {nameOf(i)}
                    </th>
                    <td style={{ minWidth: 110 }}>
                      <NumberInput label={`Tapis de ${nameOf(i)}`} value={stack} min={1} max={1_000_000_000} onChange={(value) => change({ stacks: stacks.map((other, j) => (j === i ? value : other)) })} />
                    </td>
                    <td className="r muted only-wide">{share(stack / total)}</td>
                    <td className="r strong">{money(values[i])}</td>
                    <td className="r soft only-wide">
                      {money(prorata[i])}
                      <span className="tiny muted" style={{ display: "block" }}>
                        {signedMoney(prorata[i] - values[i])}
                      </span>
                    </td>
                    <td className="r">{stacks.length > 2 && <Button size="sm" variant="ghost" icon={X} aria-label={`Retirer ${nameOf(i)}`} onClick={() => change({ stacks: stacks.filter((_, j) => j !== i) })} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card__pad">
            <Button size="sm" icon={Plus} disabled={stacks.length >= MOST} onClick={() => change({ stacks: [...stacks, Math.round(total / stacks.length)] })}>
              Ajouter un joueur
            </Button>
          </div>
        </Card>
        <Card title="Prix">
          <Payouts value={spot.payouts} max={stacks.length} unit="€" onChange={(next) => change({ payouts: next })} />
        </Card>
      </div>

      <div className="split split--even">
        <Card
          title="Partager les gains"
          note="Le deal équitable suit l'ICM. Au prorata des jetons, le plus gros tapis touche trop."
          action={
            <Button size="sm" icon={Copy} onClick={copyDeal}>
              Copier
            </Button>
          }
        >
          <NumberField title="À garder pour le vainqueur" value={reserved} min={0} max={Math.max(0, most)} unit="€" hint={most > 0 ? `Au plus ${money(most)} : l'écart entre les deux premiers prix.` : undefined} onChange={(value) => change({ reserved: value })} />
          <ul className="lines">
            {deal.map((amount, i) => (
              <li key={i} className="lines__item row row--between">
                <span>{nameOf(i)}</span>
                <strong className="num">{money(amount)}</strong>
              </li>
            ))}
          </ul>
          {kept > 0 && <p className="small muted">Chacun touche sa part tout de suite, et {money(kept)} restent à jouer.</p>}
        </Card>

        <Card title="Payer un tapis" note="L'équité qu'il te faut, en jetons puis en argent.">
          <div className="grid" style={{ "--min": "170px", "--gap": "var(--s3)" } as React.CSSProperties}>
            <SelectField label="Tu es" value={String(me)} options={players} onChange={(value) => setHero(Number(value))} />
            <SelectField label="Il fait tapis" value={String(him)} options={players.filter((_, i) => i !== me)} onChange={(value) => setVillain(Number(value))} />
          </div>
          <NumberField title="Blindes et antes déjà au milieu" value={dead} min={0} max={1_000_000_000} unit="jetons" onChange={setDead} />
          <div className="stats">
            <Stat label="En jetons" value={share(needs.chips, 1)} />
            <Stat label="Avec l'ICM" value={share(needs.icm, 1)} note={`${fmt((needs.icm - needs.chips) * 100, 1)} points de plus`} />
          </div>
          <p className="small soft">
            Passer te laisse {money(needs.fold)}. Payer et gagner : {money(needs.win)}. Payer et perdre : {needs.lose < 0.005 ? "0 €" : money(needs.lose)}.
          </p>
        </Card>
      </div>

      <Card title="Qui doit éviter qui" note="Équité supplémentaire exigée pour jouer tout son tapis, en points. Plus c'est foncé, plus il faut éviter l'affrontement." flush>
        <div className="table-scroll">
          <table className="table pressure">
            <thead>
              <tr>
                <th scope="col">Toi ↓ contre →</th>
                {stacks.map((_, i) => (
                  <th key={i} scope="col" className="r">
                    {nameOf(i)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pressure.map((line, i) => (
                <tr key={i}>
                  <th scope="row" className="nowrap">
                    {nameOf(i)}
                  </th>
                  {line.map((cell, j) => (
                    <td key={j} className="r num" style={cell ? { background: `color-mix(in oklab, var(--down) ${Math.round(Math.max(0, cell.riskPremium / strongest) * 55)}%, transparent)` } : undefined}>
                      {cell ? (
                        <>
                          <strong>+{fmt(Math.max(0, cell.riskPremium) * 100, 1)}</strong>
                          <span className="tiny" style={{ display: "block" }}>
                            ×{fmt(cell.factor, 2)}
                          </span>
                        </>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted card__pad">
          ×2 : un jeton perdu coûte deux fois ce que rapporte un jeton gagné (<Term word="bubble factor">bubble factor</Term>).
        </p>
      </Card>
      <Alert>L'ICM suppose des joueurs de même niveau et ignore la position à venir. Si tu es nettement plus fort que la table, tu peux refuser un partage.</Alert>
    </>
  );
}

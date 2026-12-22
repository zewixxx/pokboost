/** Tournois à primes : combien de jetons vaut une tête, et ce que ça change pour payer. */
import { bountyInChips, requiredEquity } from "../../core/icm/bounty";
import { createStore, useStore } from "../../data/store";
import { NumberField, Segmented, Slider } from "../../ui/Fields";
import { bb, fmt, money, share } from "../../ui/format";
import { Alert, Card, Stat } from "../../ui/Layout";

type Kind = "pko" | "ko";
interface BountySpot {
  kind: Kind;
  prizePart: number;
  bounty: number;
  startingStack: number;
  bigBlind: number;
  ownValue: number;
  call: number;
  pot: number;
  covers: boolean;
}

const spotStore = createStore<BountySpot>({ kind: "pko", prizePart: 5, bounty: 7.5, startingStack: 20_000, bigBlind: 1_000, ownValue: 0.4, call: 9, pot: 11.5, covers: true });

export function Bounty() {
  const spot = useStore(spotStore);
  const change = (changes: Partial<BountySpot>) => spotStore.set((previous) => ({ ...previous, ...changes }));
  const worth = (bounty: number) => bountyInChips({ bounty, immediateShare: spot.kind === "pko" ? 0.5 : 1, prizePart: spot.prizePart, startingStack: spot.startingStack, ownBountyValue: spot.kind === "pko" ? spot.ownValue : 0 });
  const chips = worth(spot.bounty);
  const blinds = chips / spot.bigBlind;
  const needs = requiredEquity(spot.call, spot.pot, spot.covers ? blinds : 0);
  const examples = [1, 2, 4, 8].map((times) => ({ times, bounty: spot.prizePart * times, blinds: worth(spot.prizePart * times) / spot.bigBlind }));

  return (
    <div className="split split--controls">
      <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
        <Card title="Cette prime vaut" note="Les jetons qu'il faudrait gagner pour la même somme.">
          <div className="stats">
            <Stat label="En blindes" value={bb(blinds)} />
            <Stat label="En jetons" value={fmt(chips, 0)} />
            <Stat label="Part touchée tout de suite" value={money(spot.kind === "pko" ? spot.bounty / 2 : spot.bounty)} />
          </div>
        </Card>
        <Card title="Payer son tapis" note="L'équité minimale pour que le paiement soit rentable.">
          <div className="grid" style={{ "--min": "130px", "--gap": "var(--s3)" } as React.CSSProperties}>
            <NumberField title="À payer" value={spot.call} min={0.1} max={1000} unit="bb" onChange={(call) => change({ call })} />
            <NumberField title="Pot avant de payer" value={spot.pot} min={0.1} max={5000} unit="bb" hint="Sa mise comprise." onChange={(pot) => change({ pot })} />
          </div>
          <div className="picker__line">
            <span className="picker__title">Ton tapis</span>
            <Segmented
              label="Ton tapis"
              value={spot.covers ? "oui" : "non"}
              options={[
                { value: "oui", label: "Je le couvre" },
                { value: "non", label: "Il me couvre" },
              ]}
              onChange={(value) => change({ covers: value === "oui" })}
            />
          </div>
          <div className="stats">
            <Stat label="Sans la prime" value={share(needs.without, 1)} />
            <Stat label="Avec la prime" value={share(needs.with, 1)} note={spot.covers ? `${fmt((needs.without - needs.with) * 100, 1)} points de moins` : "Elle ne compte pas"} />
          </div>
          {!spot.covers && <p className="small soft">Tu ne peux pas l'éliminer sur ce coup : sa prime ne s'ajoute pas au pot.</p>}
        </Card>
        <Card title="Repères" note="Pour ce tournoi, à ce niveau de blindes." flush>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Prime affichée</th>
                  <th scope="col" className="r">
                    Valeur
                  </th>
                </tr>
              </thead>
              <tbody>
                {examples.map((line) => (
                  <tr key={line.times}>
                    <td>
                      {money(line.bounty)} <span className="muted small">{line.times === 1 ? "(prime de départ)" : `(×${line.times})`}</span>
                    </td>
                    <td className="r strong">{bb(line.blinds)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
        <Card title="Le tournoi">
          <Segmented
            label="Type de primes"
            value={spot.kind}
            options={[
              { value: "pko", label: "KO progressif" },
              { value: "ko", label: "KO classique" },
            ]}
            onChange={(kind: Kind) => change({ kind })}
          />
          <p className="small muted">{spot.kind === "pko" ? "Tu touches la moitié de la prime, l'autre moitié grossit la tienne." : "Tu touches toute la prime, toujours la même."}</p>
          <div className="grid" style={{ "--min": "130px", "--gap": "var(--s3)" } as React.CSSProperties}>
            <NumberField title="Entrée hors prime" value={spot.prizePart} min={0.01} max={100_000} unit="€" hint="La part qui va aux prix." onChange={(prizePart) => change({ prizePart })} />
            <NumberField title="Prime sur sa tête" value={spot.bounty} min={0} max={1_000_000} unit="€" onChange={(bounty) => change({ bounty })} />
            <NumberField title="Tapis de départ" value={spot.startingStack} min={100} max={10_000_000} unit="jetons" onChange={(startingStack) => change({ startingStack })} />
            <NumberField title="Grosse blinde" value={spot.bigBlind} min={1} max={10_000_000} unit="jetons" onChange={(bigBlind) => change({ bigBlind })} />
          </div>
          {spot.kind === "pko" && (
            <div className="picker__line">
              <span className="picker__title">Ce que vaut ta propre prime pour toi : {share(spot.ownValue)}</span>
              <Slider label="Valeur de ta propre prime" value={spot.ownValue * 100} min={0} max={100} step={5} text={share(spot.ownValue)} onChange={(value) => change({ ownValue: value / 100 })} />
              <p className="small muted">Elle ne se touche qu'en gagnant le tournoi : 30 à 50 % est raisonnable au début.</p>
            </div>
          )}
        </Card>
        <Alert>Plus les blindes montent, moins une même prime pèse. En début de tournoi, elle vaut souvent plusieurs blindes : c'est là qu'on paie plus large.</Alert>
      </div>
    </div>
  );
}

/** Lire sa situation : profondeur, rythme des blindes, distance aux prix. */
import { createStore, useStore } from "../../data/store";
import { LinkButton } from "../../ui/Button";
import { NumberField, Segmented, Slider } from "../../ui/Fields";
import { bb, fmt, plural, share } from "../../ui/format";
import { Alert, Card, Stat } from "../../ui/Layout";

interface StructureSpot {
  stack: number;
  bigBlind: number;
  ante: "sans" | "bb" | "joueur";
  seats: number;
  entrants: number;
  left: number;
  paid: number;
  startingStack: number;
  /** Hausse des blindes d'un niveau à l'autre. */
  growth: number;
}

const spotStore = createStore<StructureSpot>({ stack: 24_000, bigBlind: 1_000, ante: "bb", seats: 8, entrants: 180, left: 45, paid: 27, startingStack: 10_000, growth: 30 });

interface Zone {
  from: number;
  name: string;
  advice: string;
  lesson: { id: string; label: string };
}

/** Du plus profond au plus court : ce qu'on peut encore faire avec son tapis. */
const ZONES: Zone[] = [
  { from: 40, name: "Profond", advice: "Tout le jeu est permis : petites ouvertures, sur-relances sans tapis, tirages rentables en position.", lesson: { id: "phases-tournoi", label: "Les phases d'un tournoi" } },
  { from: 25, name: "Confortable", advice: "Ouvre à 2 ou 2,2 bb et garde l'initiative. Évite de suivre les sur-relances hors de position.", lesson: { id: "phases-tournoi", label: "Les phases d'un tournoi" } },
  { from: 15, name: "Sur-relance à tapis", advice: "Ton arme : faire tapis par-dessus les ouvertures larges. Suivre une ouverture pour voir un flop devient rare.", lesson: { id: "petit-tapis", label: "Jouer un petit tapis" } },
  { from: 10, name: "Court", advice: "Ouvre seulement ce que tu es prêt à jouer pour ton tapis, et pousse depuis le bouton et la petite blinde.", lesson: { id: "petit-tapis", label: "Jouer un petit tapis" } },
  { from: 0, name: "Tapis ou passe", advice: "Plus de demi-mesure : tapis en premier, ou passe. Agis avant de descendre sous 5 bb, quand plus personne ne passe.", lesson: { id: "petit-tapis", label: "Jouer un petit tapis" } },
];
const zoneOf = (blinds: number) => ZONES.find((zone) => blinds >= zone.from)!;

export function Structure() {
  const spot = useStore(spotStore);
  const change = (changes: Partial<StructureSpot>) => spotStore.set((previous) => ({ ...previous, ...changes }));
  const roundCost = 1.5 + (spot.ante === "bb" ? 1 : spot.ante === "joueur" ? 0.125 * spot.seats : 0);
  const blinds = spot.stack / spot.bigBlind;
  const rounds = blinds / roundCost;
  const average = (spot.entrants * spot.startingStack) / Math.max(1, spot.left);
  const zone = zoneOf(blinds);
  const toMoney = spot.left - spot.paid;
  const levels = Array.from({ length: 6 }, (_, i) => {
    const bigBlind = spot.bigBlind * (1 + spot.growth / 100) ** i;
    return { bigBlind, blinds: spot.stack / bigBlind, average: average / bigBlind };
  });

  return (
    <div className="split split--controls">
      <div className="stack" style={{ "--gap": "var(--s5)" } as React.CSSProperties}>
        <Card title={zone.name} note={`Ton tapis : ${bb(blinds)}.`}>
          <p>{zone.advice}</p>
          <div className="stats">
            <Stat label="Tours restants" value={fmt(rounds, 1)} note={`${plural(Math.floor(rounds * spot.seats), "main")} avant de tout perdre en blindes`} />
            <Stat label="Tapis moyen" value={bb(average / spot.bigBlind)} note={`Le tien : ${share(spot.stack / average)} de la moyenne`} />
            <Stat label="Places payées" value={toMoney > 0 ? `Encore ${fmt(toMoney, 0)}` : "Atteintes"} note={toMoney > 0 ? `${plural(toMoney, "élimination", "éliminations")} avant les prix` : "Vise maintenant les premières places"} />
          </div>
          <div className="row">
            <LinkButton size="sm" to={`cours/${zone.lesson.id}`}>
              Cours : {zone.lesson.label.toLowerCase()}
            </LinkButton>
            {blinds < 13 && (
              <LinkButton size="sm" to="tournoi">
                Voir les ranges de tapis
              </LinkButton>
            )}
            {blinds >= 13 && blinds < 27 && (
              <LinkButton size="sm" to="tournoi/sur-relance">
                Calculer une sur-relance à tapis
              </LinkButton>
            )}
          </div>
        </Card>
        {toMoney > 0 && toMoney <= Math.max(3, spot.paid * 0.15) && (
          <Alert tone="warn" title="La bulle est proche">
            {spot.stack > average ? "Les tapis moyens veulent éviter l'élimination : relance plus souvent contre eux, évite seulement les plus gros que toi." : "Évite les tapis qui te couvrent : être éliminé maintenant coûte très cher."}
          </Alert>
        )}
        <Card title="Si ton tapis ne bouge pas" note="Aux niveaux suivants, avec la hausse choisie." flush>
          <div className="table-scroll">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Niveau</th>
                  <th scope="col" className="r">
                    Grosse blinde
                  </th>
                  <th scope="col" className="r">
                    Ton tapis
                  </th>
                  <th scope="col">Zone</th>
                </tr>
              </thead>
              <tbody>
                {levels.map((level, i) => (
                  <tr key={i}>
                    <td>{i === 0 ? "Maintenant" : `+${i}`}</td>
                    <td className="r">{fmt(level.bigBlind, 0)}</td>
                    <td className="r strong">{bb(level.blinds)}</td>
                    <td>{zoneOf(level.blinds).name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <Card title="Ta situation">
        <div className="grid" style={{ "--min": "130px", "--gap": "var(--s3)" } as React.CSSProperties}>
          <NumberField title="Ton tapis" value={spot.stack} min={1} max={1_000_000_000} unit="jetons" onChange={(stack) => change({ stack })} />
          <NumberField title="Grosse blinde" value={spot.bigBlind} min={1} max={100_000_000} unit="jetons" onChange={(bigBlind) => change({ bigBlind })} />
          <NumberField title="Joueurs à ta table" value={spot.seats} min={2} max={10} onChange={(seats) => change({ seats: Math.round(seats) })} />
          <NumberField title="Tapis de départ" value={spot.startingStack} min={1} max={10_000_000} unit="jetons" onChange={(startingStack) => change({ startingStack })} />
          <NumberField title="Inscrits" value={spot.entrants} min={2} max={1_000_000} onChange={(entrants) => change({ entrants: Math.round(entrants), left: Math.min(spot.left, Math.round(entrants)) })} />
          <NumberField title="Joueurs restants" value={spot.left} min={1} max={spot.entrants} onChange={(left) => change({ left: Math.round(left) })} />
          <NumberField title="Places payées" value={spot.paid} min={1} max={spot.entrants} onChange={(paid) => change({ paid: Math.round(paid) })} />
        </div>
        <div className="picker__line">
          <span className="picker__title">Antes</span>
          <Segmented
            label="Antes"
            value={spot.ante}
            options={[
              { value: "sans", label: "Aucune" },
              { value: "bb", label: "Grosse blinde (1 bb)" },
              { value: "joueur", label: "0,125 bb chacun" },
            ]}
            onChange={(ante: StructureSpot["ante"]) => change({ ante })}
          />
        </div>
        <div className="picker__line">
          <span className="picker__title">Hausse des blindes par niveau : {spot.growth} %</span>
          <Slider label="Hausse des blindes par niveau" value={spot.growth} min={10} max={100} step={5} text={`${spot.growth} %`} onChange={(growth) => change({ growth })} />
          <p className="small muted">20 à 30 % dans un tournoi lent, 40 à 60 % dans un turbo.</p>
        </div>
      </Card>
    </div>
  );
}

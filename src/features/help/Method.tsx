import { QUALITY_LABEL, type Quality } from "../../core/analysis/types";
import { href } from "../../app/router";
import { Badge, Card } from "../../ui/Layout";
import { QualityMark } from "../../ui/poker/QualityMark";

const SOURCES: { name: string; when: string; trust: "Haute" | "Moyenne" | "Faible"; text: string }[] = [
  { name: "Calcul direct", when: "Face à un tapis avant le flop", trust: "Haute", text: "Ton équité contre la range estimée de l'adversaire, comparée au prix à payer." },
  { name: "Équilibre tapis ou passe", when: "Tournoi, tapis court, personne n'est entré", trust: "Haute", text: "Solution de Nash recalculée avec la profondeur et les antes de la main." },
  { name: "Solveur", when: "Turn et river, à deux joueurs", trust: "Moyenne", text: "Les deux ranges jouent au mieux l'une contre l'autre. Le résultat dépend des ranges estimées au départ." },
  { name: "Tableau de référence", when: "Avant le flop", trust: "Moyenne", text: "66 tableaux simplifiés, par position, profondeur et format." },
  { name: "Estimation", when: "Flop, et coups à trois joueurs ou plus", trust: "Faible", text: "Valeur approchée de chaque option, réglée sur les résultats du solveur. Seuls les écarts nets sont signalés : au flop, l'application ne tranche pas entre miser et checker une bonne main." },
];

const THRESHOLDS: { quality: Quality; text: string }[] = [
  { quality: "bon", text: "Moins de 0,12 bb perdue, ou moins de 1,5 % du pot." },
  { quality: "correct", text: "Moins de 0,45 bb, ou moins de 4,5 % du pot." },
  { quality: "erreur", text: "Au-delà." },
  { quality: "grosse-erreur", text: "Au moins 2 bb et 12 % du pot." },
];

const TRUST_TONE = { Haute: "pos", Moyenne: "info", Faible: "warn" } as const;

/** Ce que l'application calcule, ce qu'elle estime, et jusqu'où s'y fier. */
export function Method() {
  return (
    <>
      <Card title="D'où vient un verdict ?" note="Le moteur prend toujours la méthode la plus sûre possible, et l'écrit sous chaque décision.">
        <ul className="issues">
          {SOURCES.map((source) => (
            <li key={source.name} className="issues__item">
              <span className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
                <strong>{source.name}</strong>
                <Badge tone={TRUST_TONE[source.trust]}>Fiabilité {source.trust.toLowerCase()}</Badge>
              </span>
              <span className="small muted">{source.when}</span>
              <span className="soft">{source.text}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Que valent les notes ?" note="On compare la décision prise à la meilleure option, en grosses blindes et en part du pot.">
        <dl className="keys">
          {THRESHOLDS.map(({ quality, text }) => (
            <div key={quality}>
              <dt>
                <QualityMark quality={quality} />
                <span className="sr-only">{QUALITY_LABEL[quality]}</span>
              </dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p className="small muted">La note juge la décision, jamais le résultat : on peut bien jouer et perdre le coup.</p>
      </Card>

      <Card title="Ce qu'il faut garder en tête">
        <ul className="bullets">
          <li>
            <strong>Les mains adverses sont estimées</strong> d'après les actions du coup. Face à un joueur très particulier, choisis son profil dans l'écran de la main : le verdict sera refait.
          </li>
          <li>
            <strong>Les tableaux préflop sont simplifiés :</strong> fréquences arrondies, une seule taille de relance. Ils suivent les grands principes des solveurs, pas une solution au centième près.
          </li>
          <li>
            <strong>En tournoi, les verdicts comptent en jetons.</strong> Près de l'argent ou en table finale, vérifie avec l'outil{" "}
            <a className="link" href={href("tournoi/icm")}>
              ICM
            </a>
            .
          </li>
          <li>
            <strong>Les primes ne sont pas chiffrées dans le verdict.</strong> L'outil{" "}
            <a className="link" href={href("tournoi/primes")}>
              Primes
            </a>{" "}
            donne le bon prix.
          </li>
          <li>
            <strong>Les petits échantillons trompent.</strong> Les statistiques affichent leur marge d'erreur, et se taisent tant qu'elles ne veulent rien dire.
          </li>
          <li>
            <strong>L'EV des tapis</strong> remplace la chance du tirage par ta part du pot, mais ne corrige pas la chance des cartes reçues.
          </li>
          <li>
            <strong>PMU, PartyPoker, Bwin, Betclic et Unibet sont lus en version bêta :</strong> vérifie quelques mains après le premier import.
          </li>
        </ul>
      </Card>
    </>
  );
}

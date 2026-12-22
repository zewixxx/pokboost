import { Phone } from "lucide-react";
import { href } from "../../app/router";
import { ExternalButton } from "../../ui/Button";
import { Alert, Card } from "../../ui/Layout";

const SIGNS = [
  "Je joue plus longtemps ou plus cher que prévu.",
  "Je rejoue pour récupérer ce que j'ai perdu.",
  "Je joue l'argent du loyer, des courses ou d'un crédit.",
  "Je cache mes pertes à mes proches.",
  "Le jeu me rend irritable, ou m'empêche de dormir.",
];

/** Garder le contrôle : signaux, règles simples, aide gratuite. */
export function Responsible() {
  return (
    <>
      <Alert tone="warn" title="Interdit aux moins de 18 ans">
        Jouer comporte des risques : endettement, isolement, dépendance.
      </Alert>
      <Card title="Parler à quelqu'un" note="Anonyme, tous les jours de 8 h à 2 h, appel non surtaxé.">
        <p className="help-line">
          <Phone size={22} aria-hidden />
          <a href="tel:0974751313">09 74 75 13 13</a>
        </p>
        <p className="soft">Joueurs Info Service répond aux joueurs comme à leur entourage.</p>
        <div className="row">
          <ExternalButton url="https://www.joueurs-info-service.fr">Joueurs Info Service</ExternalButton>
          <ExternalButton url="https://anj.fr">Demander une interdiction de jeu (ANJ)</ExternalButton>
        </div>
      </Card>
      <Card title="Des signes qui doivent alerter">
        <ul className="bullets">
          {SIGNS.map((sign) => (
            <li key={sign}>{sign}</li>
          ))}
        </ul>
        <p className="small muted">Un seul suffit pour faire une pause et en parler.</p>
      </Card>
      <Card title="Garder la main">
        <ul className="bullets">
          <li>
            Sépare l'argent du poker de celui de la vie courante, et suis-le dans{" "}
            <a className="link" href={href("bankroll")}>
              Bankroll
            </a>
            .
          </li>
          <li>Fixe la durée et la perte maximale avant de jouer, pas pendant.</li>
          <li>Règle les limites de dépôt, de mise et de temps dans ton compte de jeu.</li>
          <li>
            Note ton état avant et après chaque session dans le{" "}
            <a className="link" href={href("journal")}>
              Journal
            </a>
            .
          </li>
        </ul>
        <p className="small muted">La table de Pokboost se joue sans argent réel.</p>
      </Card>
    </>
  );
}

/** Profils d'adversaires : d'après quelques statistiques fiables, un style et des conseils pour l'exploiter. */
import { statById, type Counters } from "./facts";

export type ProfileId = "inconnu" | "nit" | "tag" | "lag" | "station" | "maniaque" | "passif";

export interface Profile {
  id: ProfileId;
  label: string;
  short: string;
  description: string;
  advice: string[];
}

export const PROFILES: Record<ProfileId, Profile> = {
  inconnu: {
    id: "inconnu",
    label: "Pas assez de mains",
    short: "?",
    description: "Moins de 40 mains : toute conclusion serait du hasard.",
    advice: ["Joue ta stratégie normale et continue d'observer."],
  },
  nit: {
    id: "nit",
    label: "Très serré",
    short: "Serré",
    description: "Joue peu de mains et abandonne souvent : quand il met de l'argent, il a une main.",
    advice: [
      "Vole ses blindes plus souvent, avec une petite relance.",
      "Abandonne face à ses relances postflop sans main très forte.",
      "Mise petit et souvent au flop : il jette beaucoup.",
    ],
  },
  tag: {
    id: "tag",
    label: "Serré agressif",
    short: "Solide",
    description: "Sélectif avant le flop, agressif ensuite. C'est le profil d'un bon régulier.",
    advice: [
      "Évite les gros pots sans la position.",
      "Défends normalement : il a des bluffs dans ses mises.",
      "Cherche plutôt les joueurs faibles de la table.",
    ],
  },
  lag: {
    id: "lag",
    label: "Large agressif",
    short: "Large",
    description: "Joue beaucoup de mains et met la pression, souvent avec des mains moyennes.",
    advice: [
      "Sur-relance-le davantage pour la valeur, avec tes bonnes mains.",
      "Paie plus large ses mises : il bluffe plus que la moyenne.",
      "Laisse-le miser à ta place avec tes très grosses mains.",
    ],
  },
  station: {
    id: "station",
    label: "Payeur",
    short: "Payeur",
    description: "Paie trop et relance peu : il n'aime pas se coucher.",
    advice: [
      "Ne le bluffe presque jamais.",
      "Mise gros et sur trois rues avec tes mains de valeur, même moyennes.",
      "Quand il relance enfin, il a une main très forte : couche-toi.",
    ],
  },
  maniaque: {
    id: "maniaque",
    label: "Hyper agressif",
    short: "Maniaque",
    description: "Relance et mise sans arrêt, avec presque n'importe quoi.",
    advice: [
      "Resserre tes ouvertures et joue pour la valeur.",
      "Paie avec tes mains moyennes : elles battent ses bluffs.",
      "Ne te lance pas dans une guerre de relances sans main.",
    ],
  },
  passif: {
    id: "passif",
    label: "Serré passif",
    short: "Passif",
    description: "Joue peu de mains et mise rarement : ses mises sont honnêtes.",
    advice: [
      "Prends l'initiative : il laisse beaucoup de petits pots.",
      "Respecte ses mises et ses relances, elles montrent une vraie main.",
      "Prends les cartes gratuites qu'il te donne avec tes tirages.",
    ],
  },
};

/** Style d'un joueur ; « inconnu » tant que l'échantillon ne permet pas de conclure. */
export function profileOf(counters: Counters): Profile {
  if (counters.hands < 40) return PROFILES.inconnu;
  const vpip = statById("vpip").read(counters).value;
  const pfr = statById("pfr").read(counters).value;
  const { value: af, sample } = statById("af").read(counters);
  const aggression = sample >= 10 && Number.isFinite(af) ? af : 2;
  const gap = vpip - pfr;
  if (vpip >= 45 && pfr >= 30) return PROFILES.maniaque;
  if (vpip >= 30 && (gap >= 13 || aggression < 1.4)) return PROFILES.station;
  if (vpip >= 28) return PROFILES.lag;
  if (vpip < 15) return pfr < vpip * 0.55 ? PROFILES.passif : PROFILES.nit;
  if (pfr < vpip * 0.5 || aggression < 1.2) return PROFILES.passif;
  return PROFILES.tag;
}

export interface Exploit {
  /** Ce que les chiffres montrent. */
  finding: string;
  /** Ce qu'il faut en faire. */
  action: string;
  sample: number;
}

/** Conseils précis tirés de statistiques dont l'échantillon est suffisant. */
export function exploitsFor(counters: Counters): Exploit[] {
  const list: Exploit[] = [];
  const read = (id: Parameters<typeof statById>[0]) => statById(id).read(counters);
  const check = (
    id: Parameters<typeof statById>[0],
    minimum: number,
    test: (value: number) => boolean,
    finding: (value: string) => string,
    action: string,
  ) => {
    const { value, sample } = read(id);
    if (sample >= minimum && Number.isFinite(value) && test(value))
      list.push({ finding: finding(`${Math.round(value)} %`), action, sample });
  };
  check("foldTo3Bet", 12, (v) => v >= 65, (v) => `Abandonne face au 3-bet ${v} du temps`, "Sur-relance ses ouvertures plus souvent, même avec des mains moyennes qui bloquent ses As.");
  check("foldTo3Bet", 12, (v) => v <= 35, (v) => `N'abandonne que ${v} du temps face au 3-bet`, "Sur-relance uniquement pour la valeur : tes bluffs ne passeront pas.");
  check("foldToSteal", 15, (v) => v >= 72, (v) => `Laisse ses blindes ${v} du temps`, "Ouvre très large au bouton et au cutoff quand il est en blinde.");
  check("foldToCbet", 12, (v) => v >= 58, (v) => `Se couche au flop ${v} du temps face à une mise`, "Mise petit au flop presque à chaque fois.");
  check("foldToCbet", 12, (v) => v <= 32, (v) => `Ne se couche que ${v} du temps au flop`, "Mise pour la valeur et abandonne tes bluffs dès le flop.");
  check("cbet", 12, (v) => v >= 80, (v) => `Mise au flop ${v} du temps`, "Relance ou suis plus souvent au flop : il mise avec trop de mains faibles.");
  check("turnCbet", 10, (v) => v <= 32, (v) => `Ne mise la turn que ${v} du temps après le flop`, "Suis au flop pour lui prendre le pot à la turn.");
  check("threeBet", 25, (v) => v <= 3.5, (v) => `Ne sur-relance que ${v} du temps`, "Couche-toi face à son 3-bet sauf avec tes toutes meilleures mains.");
  check("threeBet", 25, (v) => v >= 14, (v) => `Sur-relance ${v} du temps`, "Resserre tes ouvertures devant lui, et sur-sur-relance plus souvent.");
  check("wtsd", 25, (v) => v >= 36, (v) => `Va à l'abattage ${v} du temps`, "Oublie les bluffs à la river, mise plus gros pour la valeur.");
  check("limp", 60, (v) => v >= 12, (v) => `Limpe ${v} de ses mains`, "Relance pour l'isoler avec un large éventail de mains, en position.");
  return list.sort((a, b) => b.sample - a.sample).slice(0, 5);
}

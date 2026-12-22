import {
  BarChart3, BookOpen, Calculator, Dumbbell, FileUp, Grid3x3, HelpCircle, Home, Layers, NotebookPen, Scale, Settings, Spade, Trophy, Users, Wallet, type LucideIcon,
} from "lucide-react";

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Mots qui mènent à cette page dans la recherche. */
  keywords: string;
}

export interface NavGroup {
  title: string | null;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  { title: null, items: [{ to: "", label: "Accueil", icon: Home, keywords: "programme du jour objectif serie" }] },
  {
    title: "Apprendre",
    items: [
      { to: "cours", label: "Cours", icon: BookOpen, keywords: "lecons theorie debutant apprendre" },
      { to: "entrainement", label: "Entraînement", icon: Dumbbell, keywords: "exercices quiz drills preflop cotes outs" },
      { to: "jouer", label: "Jouer", icon: Spade, keywords: "table bots adversaires partie sit and go expresso duel" },
    ],
  },
  {
    title: "Analyser",
    items: [
      { to: "mains", label: "Mes mains", icon: Layers, keywords: "historique replay sessions tournois revoir analyse" },
      { to: "stats", label: "Statistiques", icon: BarChart3, keywords: "gains courbe vpip pfr positions fuites leaks erreurs" },
      { to: "adversaires", label: "Adversaires", icon: Users, keywords: "joueurs profils notes exploiter" },
    ],
  },
  {
    title: "Outils",
    items: [
      { to: "ranges", label: "Ranges", icon: Grid3x3, keywords: "tableaux preflop grille ouverture defense 3-bet" },
      { to: "equite", label: "Équité", icon: Scale, keywords: "calculateur odds chances main contre range" },
      { to: "solveur", label: "Solveur", icon: Calculator, keywords: "gto equilibre turn river strategie" },
      { to: "tournoi", label: "Tournoi", icon: Trophy, keywords: "icm deal partage push fold nash prime bounty ko" },
    ],
  },
  {
    title: "Carrière",
    items: [
      { to: "bankroll", label: "Bankroll", icon: Wallet, keywords: "capital argent limites variance ruine sessions" },
      { to: "journal", label: "Journal", icon: NotebookPen, keywords: "mental tilt routine notes objectif" },
    ],
  },
];

export const NAV_FOOT: NavItem[] = [
  { to: "importer", label: "Importer", icon: FileUp, keywords: "fichiers historique dossier winamax pokerstars pmu betclic unibet ggpoker" },
  { to: "reglages", label: "Réglages", icon: Settings, keywords: "theme apparence sauvegarde donnees diagnostic effets sons tapis couleurs" },
  { to: "aide", label: "Aide", icon: HelpCircle, keywords: "raccourcis glossaire methode limites jeu responsable" },
];

/** Barre du bas sur mobile ; le reste se trouve derrière « Plus ». */
export const DOCK: string[] = ["", "cours", "jouer", "mains"];

export const ALL_ITEMS: NavItem[] = [...NAV.flatMap((group) => group.items), ...NAV_FOOT];

export interface SubPage extends NavItem {
  parent: string;
}

const under = (parent: string, pages: [to: string, label: string, keywords: string][]): SubPage[] => {
  const icon = ALL_ITEMS.find((item) => item.label === parent)!.icon;
  return pages.map(([to, label, keywords]) => ({ to, label, keywords, parent, icon }));
};

/** Onglets des écrans : trouvables directement par la recherche. */
export const SUBPAGES: SubPage[] = [
  ...under("Statistiques", [
    ["stats/fuites", "Fuites", "leaks erreurs repetees cout plan corriger"],
    ["stats/decisions", "Qualité des décisions", "note precision rue street"],
    ["stats/positions", "Gains par position", "bouton blindes cutoff mains de depart"],
    ["stats/jeu", "Style de jeu", "vpip pfr 3-bet agressif serre large profil"],
  ]),
  ...under("Ranges", [["ranges/perso", "Mes ranges", "enregistrer peindre creer notation"]]),
  ...under("Tournoi", [
    ["tournoi", "Tapis ou passe", "push fold nash court ouverture payer"],
    ["tournoi/sur-relance", "Sur-relance à tapis", "resteal 3-bet shove"],
    ["tournoi/icm", "ICM et partage des gains", "deal table finale bulle bubble factor"],
    ["tournoi/primes", "Primes", "bounty ko pko mystery"],
    ["tournoi/structure", "Mon tapis", "structure niveaux blindes m zone"],
  ]),
  ...under("Bankroll", [["bankroll/variance", "Variance et risque de ruine", "simulateur chance downswing swings"]]),
  ...under("Importer", [
    ["importer/fichiers", "Trouver mes fichiers", "ou sont historiques dossier winamax pokerstars pmu ipoker bwin bet365 fdj betclic unibet ggpoker partypoker"],
    ["importer/historique", "Imports passés", "compte rendu erreurs"],
  ]),
  ...under("Réglages", [
    ["reglages/analyse", "Réglages de l'analyse", "precision processeur vitesse adversaire coach"],
    ["reglages/donnees", "Sauvegarde et données", "restaurer exporter effacer csv backup appareil"],
    ["reglages/diagnostic", "Diagnostic", "probleme erreur verifier incident reparer bug"],
    ["reglages/application", "Installer et mettre à jour", "version windows telephone pwa assistant ia"],
  ]),
  ...under("Aide", [
    ["entrainement/erreurs", "Rejouer mes erreurs", "fuites mains ratees quiz situations revision mauvaises decisions"],
    ["aide/glossaire", "Glossaire", "mots definitions vocabulaire"],
    ["aide/methode", "Méthode et limites", "fiabilite calcul estimation solveur"],
    ["aide/en-jeu", "Pendant que tu joues", "ranger tables mosaique multitabling rooms reglement interdit autorise range-tables winamax pokerstars"],
    ["aide/raccourcis", "Raccourcis clavier", "touches"],
    ["aide/jeu-responsable", "Jeu responsable", "addiction dependance aide limites 18"],
  ]),
];

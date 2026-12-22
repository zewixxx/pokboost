import { Card } from "../../ui/Layout";

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

const GROUPS: { title: string; keys: [string[], string][] }[] = [
  {
    title: "Partout",
    keys: [
      [[mac ? "⌘" : "Ctrl", "K"], "Barre Boost : poser une question, chercher un écran, une leçon, un mot"],
      [["/"], "La même barre, d'une seule touche"],
      [["Tab"], "Passer d'un élément à l'autre"],
      [["Échap"], "Fermer une fenêtre ou une bulle"],
    ],
  },
  {
    title: "Range-tables (Windows)",
    keys: [[["Ctrl", "Alt", "R"], "Ranger les tables ouvertes, depuis n'importe quelle fenêtre"]],
  },
  {
    title: "Revoir une main",
    keys: [
      [["←", "→"], "Étape précédente, étape suivante"],
      [["Début", "Fin"], "Aller au début, à la fin"],
      [["Espace"], "Lire ou mettre en pause"],
      [["P", "N"], "Main précédente, main suivante"],
      [["M"], "Marquer la main"],
    ],
  },
  {
    title: "À la table",
    keys: [
      [["F"], "Se coucher"],
      [["C"], "Checker ou suivre"],
      [["R"], "Miser ou relancer"],
      [["1", "…", "6"], "Choisir une taille de mise"],
      [["↑", "↓"], "Ajuster la mise de 0,5 bb"],
      [["Entrée"], "Main suivante"],
    ],
  },
  {
    title: "Exercices",
    keys: [
      [["1", "…", "6"], "Choisir une réponse"],
      [["Entrée"], "Question suivante"],
    ],
  },
  {
    title: "Grilles et courbes",
    keys: [
      [["←", "↑", "→", "↓"], "Parcourir les mains ou les points"],
      [["Espace"], "Ajouter ou retirer une main, dans une grille modifiable"],
    ],
  },
];

export function Shortcuts() {
  return (
    <>
      {GROUPS.map(({ title, keys }) => (
        <Card key={title} title={title}>
          <dl className="keys">
            {keys.map(([combination, meaning]) => (
              <div key={meaning}>
                <dt>
                  {combination.map((key, i) => (key === "…" ? <span key={i}>…</span> : <kbd key={i}>{key}</kbd>))}
                </dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </Card>
      ))}
    </>
  );
}

import { updateSettings, useSettings, type Felt, type MainGame, type PlayerLevel, type Theme } from "../../data/settings";
import { cx } from "../../ui/cx";
import { Segmented, Slider, Switch, TextField } from "../../ui/Fields";
import { Card } from "../../ui/Layout";
import { play } from "../../ui/sound";
import { CardRow } from "../../ui/poker/Cards";
import { parseCards } from "../../core/cards";

const FELTS: { value: Felt; label: string }[] = [
  { value: "nuit", label: "Nuit" },
  { value: "vert", label: "Vert" },
  { value: "bleu", label: "Bleu" },
  { value: "bordeaux", label: "Bordeaux" },
  { value: "ardoise", label: "Ardoise" },
];
const SAMPLE = parseCards("AhKdQcJs");

/** Apparence et profil du joueur. Tout s'applique tout de suite. */
export function General() {
  const settings = useSettings();
  return (
    <>
      <Card title="Apparence">
        <div className="picker__line">
          <span className="picker__title">Thème</span>
          <Segmented
            label="Thème"
            value={settings.theme}
            options={[
              { value: "systeme", label: "Comme l'appareil" },
              { value: "sombre", label: "Sombre" },
              { value: "clair", label: "Clair" },
            ]}
            onChange={(theme: Theme) => updateSettings({ theme })}
          />
        </div>
        <div className="picker__line">
          <span className="picker__title">Couleur du tapis</span>
          <div className="row" role="radiogroup" aria-label="Couleur du tapis">
            {FELTS.map(({ value, label }) => (
              <button key={value} type="button" role="radio" aria-checked={settings.felt === value} className={cx("felt-choice", `felt-choice--${value}`)} onClick={() => updateSettings({ felt: value })}>
                <span className="felt-choice__swatch" aria-hidden /> {label}
              </button>
            ))}
          </div>
        </div>
        <Switch label="Jeu à quatre couleurs" hint="Carreaux bleus et trèfles verts : les tirages couleur sautent aux yeux." checked={settings.fourColors} onChange={(fourColors) => updateSettings({ fourColors })} />
        <CardRow cards={SAMPLE} size="sm" label="Aperçu des cartes" />
        <Switch label="Texte plus grand" checked={settings.largeText} onChange={(largeText) => updateSettings({ largeText })} />
        <Switch label="Effets visuels" hint="Lumière qui bouge, relief et transitions. À couper si l'application rame, ou pour rester au calme." checked={settings.effects === "complets"} onChange={(on) => updateSettings({ effects: on ? "complets" : "calmes" })} />
        <Switch label="Sons et vibrations" hint="Cartes, jetons, bonnes réponses. Les vibrations marchent sur les téléphones Android." checked={settings.sounds} onChange={(sounds) => { updateSettings({ sounds }); play("right"); }} />
      </Card>

      <Card title="Ton profil de joueur" note="Il sert à choisir les cours, les exercices et le jeu proposés en premier.">
        <TextField label="Ton nom à la table d'entraînement" value={settings.playerName} maxLength={16} onChange={(playerName) => updateSettings({ playerName })} onBlur={() => settings.playerName.trim() === "" && updateSettings({ playerName: "Toi" })} />
        <div className="picker__line">
          <span className="picker__title">Ton niveau</span>
          <Segmented
            label="Niveau"
            value={settings.level}
            options={[
              { value: "debutant", label: "Je débute" },
              { value: "intermediaire", label: "Je joue régulièrement" },
              { value: "avance", label: "Je gagne déjà" },
            ]}
            onChange={(level: PlayerLevel) => updateSettings({ level })}
          />
        </div>
        <div className="picker__line">
          <span className="picker__title">Ton jeu principal</span>
          <Segmented
            label="Jeu principal"
            value={settings.game}
            options={[
              { value: "cash", label: "Cash game" },
              { value: "mtt", label: "Tournois" },
              { value: "spin", label: "Expresso / Spin" },
            ]}
            onChange={(game: MainGame) => updateSettings({ game })}
          />
        </div>
        <div className="picker__line">
          <span className="picker__title">Objectif du jour : {settings.dailyGoal} points</span>
          <Slider label="Objectif du jour" value={settings.dailyGoal} min={5} max={100} step={5} text={`${settings.dailyGoal} points`} onChange={(dailyGoal) => updateSettings({ dailyGoal })} />
          <p className="small muted">Une question vaut 1 point, une main jouée 0,5, une leçon 10. Vingt points prennent environ dix minutes.</p>
        </div>
      </Card>
    </>
  );
}

import { useState } from "react";
import { Play, RotateCcw, Swords, Table2, Timer, Trophy, Users, type LucideIcon } from "lucide-react";
import { Page } from "../../app/Page";
import { BOT_STYLES } from "../../core/table/bots";
import { MODES, type GameMode, type OpponentMix } from "../../core/table/session";
import { useSettings, updateSettings } from "../../data/settings";
import { useStore } from "../../data/store";
import { Button } from "../../ui/Button";
import { SelectField, Switch } from "../../ui/Fields";
import { plural } from "../../ui/format";
import { Alert, Card, Tile } from "../../ui/Layout";
import { lineup, resumeGame, savedGame, startGame } from "./game";

const ICONS: Record<GameMode, LucideIcon> = { cash6: Table2, duel: Swords, spin: Timer, sng6: Users, finale: Trophy };
const MIXES: { value: OpponentMix; label: string }[] = [
  { value: "varie", label: "Table variée, comme en vrai" },
  ...Object.values(BOT_STYLES).map((style) => ({ value: style.id, label: `Que des joueurs « ${style.label.toLowerCase()} »` })),
];

export function Lobby() {
  const settings = useSettings();
  const saved = useStore(savedGame);
  const [mode, setMode] = useState<GameMode>(settings.game === "spin" ? "spin" : settings.game === "mtt" ? "sng6" : "cash6");
  const [mix, setMix] = useState<OpponentMix>(lineup.get());
  return (
    <Page title="Jouer" lead="Des parties contre des adversaires simulés, sans argent. Le coach commente tes décisions et chaque main est gardée pour la revoir.">
      {saved && (
        <Alert title={`Partie en cours : ${MODES[saved.session.mode].label}`} action={<Button size="sm" variant="primary" icon={RotateCcw} onClick={resumeGame}>Reprendre</Button>}>
          {plural(saved.session.handNumber, "main jouée", "mains jouées")}.
        </Alert>
      )}
      <section className="stack" aria-labelledby="format">
        <h2 id="format" className="card__title">Format</h2>
        <div className="grid" style={{ "--min": "270px", "--gap": "var(--s3)" } as React.CSSProperties}>
          {Object.values(MODES).map((spec) => (
            <Tile key={spec.id} icon={ICONS[spec.id]} title={spec.label} text={spec.description} pressed={mode === spec.id} onClick={() => setMode(spec.id)} />
          ))}
        </div>
      </section>
      <Card title="Réglages de la table">
        <div className="grid" style={{ "--min": "280px", "--gap": "var(--s6)" } as React.CSSProperties}>
          <SelectField label="Adversaires" value={mix} options={MIXES} onChange={setMix} hint={mix === "varie" ? "Chaque joueur a son style : à toi de le repérer." : BOT_STYLES[mix].description} />
          <div className="stack">
            <Switch label="Coach" hint="Un avis juste après chaque décision." checked={settings.coach} onChange={(coach) => updateSettings({ coach })} />
            <Switch label="Cotes et équité" hint="Le prix à payer et tes chances estimées, au moment de jouer." checked={settings.showOdds} onChange={(showOdds) => updateSettings({ showOdds })} />
          </div>
        </div>
        <div>
          <Button variant="boost" size="lg" icon={Play} onClick={() => startGame(mode, mix)}>
            S'asseoir à la table
          </Button>
        </div>
      </Card>
    </Page>
  );
}

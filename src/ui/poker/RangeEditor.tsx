import { useMemo, useState } from "react";
import { Eraser, FolderOpen } from "lucide-react";
import { CHARTS, strategyOf } from "../../core/preflop/charts";
import { comboCount, comboToClass, formatClassRange, parseRange, rangeFraction, topFraction } from "../../core/range";
import { describeChart } from "../../core/training/preflop";
import { useSavedRanges } from "../../data/personal";
import { Button } from "../Button";
import { Dialog } from "../Dialog";
import { Field, Slider, TextField } from "../Fields";
import { fmt, pct, plural } from "../format";
import { RangeGrid, type RangeLayer } from "./RangeGrid";

const ACTIONS = { raise: "Relancer", call: "Suivre", limp: "Limper", allin: "Tapis" } as const;

interface Preset {
  id: string;
  label: string;
  group: string;
  notation: () => string;
}

/** Chaque action de chaque tableau devient une range prête à l'emploi. */
const CHART_PRESETS: Preset[] = CHARTS.flatMap((chart) =>
  (Object.keys(ACTIONS) as (keyof typeof ACTIONS)[]).flatMap((action) =>
    chart[action]
      ? [
          {
            id: `${chart.id}-${action}`,
            label: `${describeChart(chart)} ${ACTIONS[action]}`,
            group: { cash: "Cash game", mtt: "Tournoi", spin: "Expresso" }[chart.game],
            notation: () => formatClassRange(strategyOf(chart)[action]!),
          },
        ]
      : [],
  ),
);

const simplify = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Catalogue de ranges toutes faites : les tiennes, puis celles des tableaux. */
export function RangeLibrary({ onPick, onClose }: { onPick: (notation: string, name: string) => void; onClose: () => void }) {
  const saved = useSavedRanges();
  const [search, setSearch] = useState("");
  const presets = useMemo<Preset[]>(() => [...saved.map((range) => ({ id: range.id, label: range.name, group: "Mes ranges", notation: () => range.notation })), ...CHART_PRESETS], [saved]);
  const words = simplify(search).split(/\s+/).filter(Boolean);
  const found = presets.filter((preset) => words.every((word) => simplify(`${preset.group} ${preset.label}`).includes(word)));
  const groups = [...new Set(found.map((preset) => preset.group))];
  return (
    <Dialog title="Choisir une range" wide onClose={onClose}>
      <div className="stack">
        <TextField label="Chercher" type="search" value={search} placeholder="bouton, défendre, 3-bet…" onChange={setSearch} autoFocus />
        {found.length === 0 && <p className="muted">Aucune range ne correspond.</p>}
        {groups.map((group) => (
          <section key={group} className="stack" style={{ "--gap": "var(--s1)" } as React.CSSProperties} aria-label={group}>
            <h3 className="small muted strong">{group}</h3>
            {found
              .filter((preset) => preset.group === group)
              .slice(0, words.length ? 40 : 12)
              .map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="option"
                  onClick={() => {
                    onPick(preset.notation(), preset.label);
                    onClose();
                  }}
                >
                  {preset.label}
                </button>
              ))}
            {!words.length && found.filter((preset) => preset.group === group).length > 12 && <p className="tiny muted">Cherche une position pour voir les autres.</p>}
          </section>
        ))}
      </div>
    </Dialog>
  );
}

interface RangeEditorProps {
  label: string;
  /** Notation, seule source de vérité : « 77+, AJs+, KQs:50% ». */
  value: string;
  onChange: (notation: string) => void;
  color?: string;
  /** Masque la grille (téléphone, formulaires courts). */
  grid?: boolean;
}

/** Range modifiable de trois façons : peindre la grille, écrire la notation, ou tirer le curseur. */
export function RangeEditor({ label, value, onChange, color = "var(--a-raise)", grid = true }: RangeEditorProps) {
  const [picking, setPicking] = useState(false);
  const { range, errors } = useMemo(() => parseRange(value), [value]);
  const classes = useMemo(() => comboToClass(range), [range]);
  const layers = useMemo<RangeLayer[]>(() => [{ id: "range", label: "Dans la range", color, weights: classes }], [classes, color]);
  const fraction = rangeFraction(range);
  const paint = (id: number, add: boolean) => {
    const next = classes.slice();
    next[id] = add ? 1 : 0;
    onChange(formatClassRange(next));
  };
  return (
    <div className="stack" style={{ "--gap": "var(--s3)" } as React.CSSProperties}>
      <div className="row row--between">
        <strong>{label}</strong>
        <span className="small num soft">
          {pct(fraction * 100, 1)} · {plural(Math.round(comboCount(range)), "combinaison")}
        </span>
      </div>
      {grid && <RangeGrid label={label} layers={layers} onPaint={paint} />}
      <Slider label="Meilleures mains" value={Math.round(fraction * 100)} min={0} max={100} text={`${fmt(fraction * 100, 0)} %`} onChange={(percent) => onChange(formatClassRange(topFraction(percent / 100)))} />
      <Field label="Notation" error={errors.length ? `Morceau non compris : ${errors.slice(0, 3).join(", ")}` : null}>
        {(id) => <textarea id={id} className="input mono" rows={2} spellCheck={false} value={value} placeholder="77+, AJs+, KQo, 76s:50%" onChange={(event) => onChange(event.target.value)} />}
      </Field>
      <div className="row">
        <Button size="sm" icon={FolderOpen} onClick={() => setPicking(true)}>
          Choisir une range
        </Button>
        <Button size="sm" variant="ghost" icon={Eraser} onClick={() => onChange("")} disabled={!value}>
          Vider
        </Button>
      </div>
      {picking && <RangeLibrary onPick={onChange} onClose={() => setPicking(false)} />}
    </div>
  );
}

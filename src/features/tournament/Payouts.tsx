import { Plus, X } from "lucide-react";
import { payoutShares } from "../../core/variance/payouts";
import { Button } from "../../ui/Button";
import { NumberInput } from "../../ui/Fields";
import { fmt } from "../../ui/format";

export interface PayoutPreset {
  label: string;
  payouts: number[];
}

const rounded = (shares: readonly number[]) => shares.map((part) => Math.round(part * 1000) / 10);

/** Neuf derniers prix d'un tournoi type de 180 joueurs : ce qu'on joue vraiment en table finale. */
const finalTable = () => {
  const shares = payoutShares(180).slice(0, 9);
  const total = shares.reduce((sum, part) => sum + part, 0);
  return rounded(shares.map((part) => part / total));
};

export const PAYOUT_PRESETS: PayoutPreset[] = [
  { label: "2 payés (65/35)", payouts: [65, 35] },
  { label: "3 payés (50/30/20)", payouts: [50, 30, 20] },
  { label: "Table finale", payouts: finalTable() },
];

interface PayoutsProps {
  value: number[];
  /** On ne peut pas payer plus de places qu'il ne reste de joueurs. */
  max: number;
  unit?: string;
  onChange: (payouts: number[]) => void;
}

/** Prix restants, de la première place à la dernière payée. */
export function Payouts({ value, max, unit, onChange }: PayoutsProps) {
  return (
    <div className="stack" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
      <span className="picker__title">Prix restants, du premier au dernier</span>
      <div className="row" style={{ "--gap": "var(--s2)" } as React.CSSProperties}>
        {PAYOUT_PRESETS.map((preset) => (
          <button key={preset.label} type="button" className="chip" aria-pressed={preset.payouts.length === value.length && preset.payouts.every((prize, i) => prize === value[i])} onClick={() => onChange(preset.payouts)}>
            {preset.label}
          </button>
        ))}
      </div>
      <ol className="prizes">
        {value.map((prize, i) => (
          <li key={i}>
            <span className="small muted num">{i + 1}</span>
            <NumberInput label={`Prix de la place ${i + 1}`} value={prize} min={0} max={100_000_000} unit={unit} onChange={(next) => onChange(value.map((other, j) => (j === i ? next : other)))} />
            {value.length > 1 && <Button size="sm" variant="ghost" icon={X} aria-label={`Retirer la place ${i + 1}`} onClick={() => onChange(value.filter((_, j) => j !== i))} />}
          </li>
        ))}
      </ol>
      <div className="row row--between">
        <Button size="sm" variant="ghost" icon={Plus} disabled={value.length >= max} onClick={() => onChange([...value, Math.round((value[value.length - 1] ?? 10) * 0.8 * 100) / 100])}>
          Ajouter un prix
        </Button>
        <span className="small muted num">Total : {fmt(value.reduce((sum, prize) => sum + prize, 0), 2)}</span>
      </div>
      {value.length > max && <p className="small muted">Seuls les {max} premiers prix comptent : il ne reste que {max} joueurs.</p>}
    </div>
  );
}

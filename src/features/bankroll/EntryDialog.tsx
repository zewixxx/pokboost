import { useState } from "react";
import { FORMAT_LABEL, type GameFormat } from "../../core/hand/types";
import { bankroll, newId, today, type BankrollEntry } from "../../data/personal";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { readNumber, Segmented, SelectField, TextField } from "../../ui/Fields";

type Sign = "gain" | "perte";

const KINDS: { value: BankrollEntry["kind"]; label: string }[] = [
  { value: "session", label: "Session" },
  { value: "depot", label: "Dépôt" },
  { value: "retrait", label: "Retrait" },
];

interface EntryDialogProps {
  /** Ligne à modifier ; sinon on en crée une. */
  entry?: BankrollEntry;
  kind?: BankrollEntry["kind"];
  currency: string;
  onClose: () => void;
}

const text = (value: number | undefined) => (value === undefined ? "" : String(Math.round(Math.abs(value) * 100) / 100).replace(".", ","));

/** « 1 h 30 », « 1h30 », « 90 » → 90 minutes. */
export function readMinutes(value: string): number | undefined {
  const match = /^\s*(?:(\d+)\s*h\s*(\d{1,2})?|(\d+)\s*(?:min|mn|m)?)\s*$/i.exec(value);
  if (!match) return undefined;
  return match[3] ? Number(match[3]) : Number(match[1]) * 60 + Number(match[2] ?? 0);
}

export function EntryDialog({ entry, kind: initial = "session", currency, onClose }: EntryDialogProps) {
  const [kind, setKind] = useState(entry?.kind ?? initial);
  const [sign, setSign] = useState<Sign>(entry && entry.amount < 0 ? "perte" : "gain");
  const [amount, setAmount] = useState(text(entry?.amount));
  const [date, setDate] = useState(entry?.date ?? today());
  const [format, setFormat] = useState<GameFormat | "">(entry?.format ?? "");
  const [stake, setStake] = useState(entry?.stake ?? "");
  const [length, setLength] = useState(entry?.minutes ? String(entry.minutes) : "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [tried, setTried] = useState(false);

  const value = Math.abs(readNumber(amount));
  const minutes = readMinutes(length);
  const amountError = !Number.isFinite(value) ? "Écris un montant, par exemple 12,50." : null;
  const dateError = /^\d{4}-\d{2}-\d{2}$/.test(date) ? null : "Choisis une date.";
  const lengthError = length.trim() && minutes === undefined ? "Écris 90 ou 1 h 30." : null;

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (amountError || dateError || lengthError) return;
    const next: BankrollEntry = {
      id: entry?.id ?? newId(),
      date,
      kind,
      amount: kind === "session" && sign === "perte" ? -value : value,
      note: note.trim(),
      ...(kind === "session" && format ? { format } : {}),
      ...(kind === "session" && stake.trim() ? { stake: stake.trim() } : {}),
      ...(kind === "session" && minutes ? { minutes } : {}),
    };
    bankroll.set((all) => ({ ...all, entries: [...all.entries.filter((item) => item.id !== next.id), next] }));
    onClose();
  };

  return (
    <Dialog
      title={entry ? "Modifier la ligne" : "Nouvelle ligne"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" type="submit" form="bankroll-entry">
            Enregistrer
          </Button>
        </>
      }
    >
      <form id="bankroll-entry" className="stack" onSubmit={save} noValidate>
        <Segmented label="Type de ligne" value={kind} options={KINDS} onChange={setKind} />
        {kind === "session" && (
          <Segmented
            label="Résultat de la session"
            value={sign}
            options={[
              { value: "gain", label: "Gagné" },
              { value: "perte", label: "Perdu" },
            ]}
            onChange={setSign}
          />
        )}
        <div className="grid" style={{ "--min": "160px", "--gap": "var(--s3)" } as React.CSSProperties}>
          <TextField label={`Montant (${currency})`} inputMode="decimal" value={amount} onChange={setAmount} error={tried ? amountError : null} autoFocus placeholder="0,00" />
          <TextField label="Date" type="date" value={date} max={today()} onChange={setDate} error={tried ? dateError : null} />
        </div>
        {kind === "session" && (
          <div className="grid" style={{ "--min": "160px", "--gap": "var(--s3)" } as React.CSSProperties}>
            <SelectField
              label="Format"
              value={format}
              options={[{ value: "", label: "Non précisé" }, ...(Object.keys(FORMAT_LABEL) as GameFormat[]).map((id) => ({ value: id, label: FORMAT_LABEL[id] }))]}
              onChange={(next: GameFormat | "") => setFormat(next)}
            />
            <TextField label="Limite" value={stake} onChange={setStake} maxLength={40} placeholder="NL10, Expresso 5 €…" />
            <TextField label="Durée" value={length} onChange={setLength} error={tried ? lengthError : null} placeholder="1 h 30" />
          </div>
        )}
        <TextField label="Note" value={note} onChange={setNote} maxLength={200} placeholder="Facultatif" />
      </form>
    </Dialog>
  );
}

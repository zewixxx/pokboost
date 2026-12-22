import { useEffect, useId, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { cx } from "./cx";

interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: (id: string) => ReactNode;
  className?: string;
}

export function Field({ label, hint, error, children, className }: FieldProps) {
  const id = useId();
  return (
    <div className={cx("field", className)}>
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      {children(id)}
      {error ? (
        <span className="field__error" role="alert">
          {error}
        </span>
      ) : (
        hint && <span className="field__hint">{hint}</span>
      )}
    </div>
  );
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  value: string;
  onChange: (value: string) => void;
}

export function TextField({ label, hint, error, value, onChange, className, ...rest }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error} className={className}>
      {(id) => <input id={id} className="input" value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={Boolean(error)} {...rest} />}
    </Field>
  );
}

/** « 2,5 » ou « 2.5 » → 2.5 ; NaN si ce n'est pas un nombre. */
export const readNumber = (text: string): number => (text.trim() === "" ? NaN : Number(text.replace(/\s/g, "").replace(",", ".")));
const show = (value: number) => (Number.isFinite(value) ? String(Math.round(value * 100) / 100).replace(".", ",") : "");

interface NumberInputProps {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  unit?: string;
  label?: string;
  className?: string;
}

/** Champ numérique qui accepte la virgule et ne corrige qu'à la sortie du champ. */
export function NumberInput({ id, value, onChange, min = -Infinity, max = Infinity, unit, label, className }: NumberInputProps) {
  const [draft, setDraft] = useState(show(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setDraft(show(value));
  }, [value, editing]);
  const read = readNumber(draft);
  const invalid = !Number.isFinite(read) || read < min || read > max;
  const input = (
    <input
      id={id}
      className={cx("input input--num", className)}
      inputMode="decimal"
      value={draft}
      aria-label={label}
      aria-invalid={editing && invalid}
      onFocus={(event) => {
        setEditing(true);
        event.target.select();
      }}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = readNumber(event.target.value);
        if (Number.isFinite(next) && next >= min && next <= max) onChange(next);
      }}
      onBlur={() => {
        setEditing(false);
        if (Number.isFinite(read)) onChange(Math.min(max, Math.max(min, read)));
        setDraft(show(value));
      }}
    />
  );
  if (!unit) return input;
  return (
    <span className="input-group">
      {input}
      <span className="input-group__unit">{unit}</span>
    </span>
  );
}

interface NumberFieldProps extends NumberInputProps {
  title: ReactNode;
  hint?: ReactNode;
}

export function NumberField({ title, hint, ...input }: NumberFieldProps) {
  return (
    <Field label={title} hint={hint}>
      {(id) => <NumberInput id={id} {...input} />}
    </Field>
  );
}

export interface Option<T extends string> {
  value: T;
  label: string;
}

interface SelectFieldProps<T extends string> {
  label: ReactNode;
  hint?: ReactNode;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}

export function SelectField<T extends string>({ label, hint, value, options, onChange }: SelectFieldProps<T>) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <select id={id} className="input" value={value} onChange={(event) => onChange(event.target.value as T)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Valeur lue par les lecteurs d'écran. */
  text?: string;
}

export function Slider({ label, value, min, max, step = 1, onChange, text }: SliderProps) {
  return (
    <input
      type="range"
      className="slider"
      aria-label={label}
      aria-valuetext={text}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ "--fill": `${((value - min) / (max - min || 1)) * 100}%` } as React.CSSProperties}
      onChange={(event) => onChange(Number(event.target.value))}
    />
  );
}

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: ReactNode;
}

export function Switch({ checked, onChange, label, hint }: SwitchProps) {
  return (
    <button type="button" role="switch" aria-checked={checked} className="switch" onClick={() => onChange(!checked)}>
      <span>
        <span className="strong">{label}</span>
        {hint && <span className="field__hint" style={{ display: "block" }}>{hint}</span>}
      </span>
      <span className="switch__track" aria-hidden />
    </button>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (value: T) => void;
}

/** Choix unique parmi quelques options courtes. Les flèches du clavier changent la sélection. */
export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  const move = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const index = options.findIndex((option) => option.value === value);
    const next = (index + step + options.length) % options.length;
    onChange(options[next].value);
    (event.currentTarget.children[next] as HTMLElement | undefined)?.focus();
  };
  return (
    <div className="segmented" role="radiogroup" aria-label={label} onKeyDown={move}>
      {options.map((option) => (
        <button key={option.value} type="button" role="radio" aria-checked={option.value === value} tabIndex={option.value === value ? 0 : -1} onClick={() => onChange(option.value)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

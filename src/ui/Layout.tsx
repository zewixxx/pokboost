import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, type LucideIcon, XCircle } from "lucide-react";
import { href } from "../app/router";
import { cx } from "./cx";

interface CardProps {
  title?: ReactNode;
  note?: ReactNode;
  action?: ReactNode;
  tight?: boolean;
  /** Sans marge intérieure, pour les tableaux et les listes. */
  flush?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  label?: string;
}

export function Card({ title, note, action, tight, flush, className, style, children, label }: CardProps) {
  return (
    <section className={cx("card", tight && "card--tight", flush && "card--flush", className)} style={style} aria-label={label}>
      {(title || action) && (
        <header className="card__head">
          <div>
            {title && <h2 className="card__title">{title}</h2>}
            {note && <p className="card__note">{note}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

type Tone = "neutral" | "pos" | "neg" | "warn" | "info" | "accent" | "hot";

interface BadgeProps {
  tone?: Tone;
  icon?: LucideIcon;
  children: ReactNode;
  title?: string;
}

export function Badge({ tone = "neutral", icon: Icon, children, title }: BadgeProps) {
  return (
    <span className={cx("badge", tone !== "neutral" && `badge--${tone}`)} title={title}>
      {Icon && <Icon size={13} aria-hidden />}
      {children}
    </span>
  );
}

const ALERT_ICON = { pos: CheckCircle2, neg: XCircle, warn: AlertTriangle, info: Info } as const;

interface AlertProps {
  tone?: keyof typeof ALERT_ICON;
  title?: string;
  action?: ReactNode;
  children?: ReactNode;
  live?: boolean;
}

export function Alert({ tone = "info", title, action, children, live }: AlertProps) {
  const Icon = ALERT_ICON[tone];
  return (
    <div className={`alert alert--${tone}`} role={live ? "status" : undefined}>
      <Icon size={18} aria-hidden />
      <div className="alert__body">
        {title && <strong>{title}</strong>}
        {title && children && <br />}
        {children}
      </div>
      {action}
    </div>
  );
}

interface EmptyProps {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

export function Empty({ icon: Icon, title, children, action }: EmptyProps) {
  return (
    <div className="empty">
      <span className="empty__icon">
        <Icon size={26} aria-hidden />
      </span>
      <h2 className="card__title">{title}</h2>
      {children && <div className="empty__text">{children}</div>}
      {action && <div className="row" style={{ justifyContent: "center" }}>{action}</div>}
    </div>
  );
}

interface ProgressProps {
  value: number;
  max?: number;
  label: string;
}

export function Progress({ value, max = 1, label }: ProgressProps) {
  const percent = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)}>
      <div className="progress__fill" style={{ width: `${percent}%`, "--part": percent } as CSSProperties} />
    </div>
  );
}

interface RingProps {
  value: number;
  max: number;
  size?: number;
  label: string;
  children: ReactNode;
}

/** Anneau de progression : il se remplit du froid au chaud. */
export function Ring({ value, max, size = 92, label, children }: RingProps) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  return (
    <div className="ring" style={{ "--size": `${size}px`, "--heat": ratio } as CSSProperties} role="img" aria-label={label}>
      <span className="ring__value">{children}</span>
    </div>
  );
}

interface StatProps {
  label: ReactNode;
  value: ReactNode;
  note?: ReactNode;
  tone?: "pos" | "neg";
}

export function Stat({ label, value, note, tone }: StatProps) {
  return (
    <div className="stat">
      <span className="stat__label">{label}</span>
      <span className={cx("stat__value", tone)}>{value}</span>
      {note && <span className="stat__note">{note}</span>}
    </div>
  );
}

interface TileProps {
  icon?: LucideIcon;
  title: ReactNode;
  text?: ReactNode;
  aside?: ReactNode;
  to?: string;
  onClick?: () => void;
  pressed?: boolean;
  disabled?: boolean;
}

/** Ligne ou carte cliquable : lien si `to`, bouton sinon. */
export function Tile({ icon: Icon, title, text, aside, to, onClick, pressed, disabled }: TileProps) {
  const body = (
    <>
      {Icon && (
        <span className="tile__icon">
          <Icon size={20} aria-hidden />
        </span>
      )}
      <span className="grow">
        <span className="tile__title" style={{ display: "block" }}>{title}</span>
        {text && <span className="tile__text" style={{ display: "block" }}>{text}</span>}
      </span>
      {aside}
    </>
  );
  if (to) return <a className="tile" href={href(to)}>{body}</a>;
  return (
    <button type="button" className="tile" onClick={onClick} aria-pressed={pressed} disabled={disabled}>
      {body}
    </button>
  );
}

export interface TabLink {
  to: string;
  label: string;
}

/** Sous-pages d'un écran. `current` est le chemin actif : son onglet reste toujours visible, même sur un petit écran. */
export function TabLinks({ tabs, current, label }: { tabs: readonly TabLink[]; current: string; label: string }) {
  const ref = useRef<HTMLElement>(null);
  const [more, setMore] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const bar = ref.current;
    if (!bar) return;
    const start = bar.scrollLeft > 2;
    const end = bar.scrollLeft + bar.clientWidth < bar.scrollWidth - 2;
    setMore((previous) => (previous.start === start && previous.end === end ? previous : { start, end }));
  }, []);
  useLayoutEffect(() => {
    const bar = ref.current;
    const active = bar?.querySelector<HTMLElement>("[aria-current]");
    if (bar && active) bar.scrollLeft = active.offsetLeft - bar.offsetLeft - (bar.clientWidth - active.offsetWidth) / 2;
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [current, measure]);
  return (
    <nav ref={ref} className={cx("tabs", more.start && "tabs--start", more.end && "tabs--end")} aria-label={label} onScroll={measure}>
      {tabs.map((tab) => (
        <a key={tab.to} href={href(tab.to)} aria-current={tab.to === current ? "page" : undefined}>
          {tab.label}
        </a>
      ))}
    </nav>
  );
}

import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { href } from "../app/router";
import { cx } from "./cx";

interface Look {
  /** « boost » : l'action qui lance tout. Une seule par écran. */
  variant?: "boost" | "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  icon?: LucideIcon;
  /** Icône après le texte (flèche « suivant »). */
  iconEnd?: LucideIcon;
  block?: boolean;
  children?: ReactNode;
}

const looks = ({ variant = "secondary", size = "md", block, children }: Look, extra?: string) =>
  cx("btn", `btn--${variant}`, size !== "md" && `btn--${size}`, block && "btn--block", !children && "btn--icon", extra);

const content = ({ icon: Icon, iconEnd: IconEnd, size, children }: Look, busy?: boolean) => {
  const px = size === "sm" ? 15 : size === "lg" ? 20 : 17;
  return (
    <>
      {busy ? <span className="spinner" aria-hidden /> : Icon && <Icon size={px} aria-hidden />}
      {children}
      {IconEnd && <IconEnd size={px} aria-hidden />}
    </>
  );
};

export interface ButtonProps extends Look, Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  busy?: boolean;
}

/** Un bouton sans texte doit recevoir `aria-label`. */
export function Button({ variant, size, icon, iconEnd, block, children, busy, className, type = "button", disabled, ...rest }: ButtonProps) {
  const look = { variant, size, icon, iconEnd, block, children };
  return (
    <button type={type} className={looks(look, className)} disabled={disabled || busy} aria-busy={busy || undefined} title={children ? undefined : rest["aria-label"]} {...rest}>
      {content(look, busy)}
    </button>
  );
}

export interface LinkButtonProps extends Look, Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "children" | "href"> {
  to: string;
}

export function LinkButton({ to, variant, size, icon, iconEnd, block, children, className, ...rest }: LinkButtonProps) {
  const look = { variant, size, icon, iconEnd, block, children };
  return (
    <a href={href(to)} className={looks(look, className)} title={children ? undefined : rest["aria-label"]} {...rest}>
      {content(look)}
    </a>
  );
}

interface ExternalProps extends Look {
  url: string;
}

/** Lien vers un autre site : s'ouvre dans le navigateur, jamais dans l'application. */
export function ExternalButton({ url, ...look }: ExternalProps) {
  return (
    <a href={url} target="_blank" rel="noreferrer noopener" className={looks(look)}>
      {content(look)}
    </a>
  );
}

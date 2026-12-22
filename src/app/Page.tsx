import { Component, useEffect, useRef, type ErrorInfo, type ReactNode } from "react";
import { ArrowLeft, RotateCcw } from "lucide-react";
import { reportIncident } from "../data/incidents";
import { Button } from "../ui/Button";
import { cx } from "../ui/cx";
import { Alert, TabLinks, type TabLink } from "../ui/Layout";
import { href } from "./router";

interface PageProps {
  title: string;
  /** Une phrase qui dit à quoi sert la page. */
  lead?: ReactNode;
  actions?: ReactNode;
  back?: { to: string; label: string };
  tabs?: { items: readonly TabLink[]; current: string };
  /** Largeur de lecture pour les textes, pleine largeur pour les outils. */
  width?: "read" | "normal" | "wide";
  children: ReactNode;
}

/** Cadre commun : titre, phrase d'explication, actions, sous-pages. Le titre reçoit le focus à l'arrivée. */
export function Page({ title, lead, actions, back, tabs, width = "normal", children }: PageProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${title} · Pokboost`;
  }, [title]);
  useEffect(() => {
    if (document.activeElement === document.body || document.activeElement?.closest(".side, .dock, .sheet")) heading.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className={cx("page", `page--${width}`)}>
      <header className="page__head">
        {back && (
          <a className="page__back" href={href(back.to)}>
            <ArrowLeft size={15} aria-hidden /> {back.label}
          </a>
        )}
        <div className="page__bar">
          <h1 ref={heading} tabIndex={-1} className="page__title">
            {title}
          </h1>
          {actions && <div className="page__actions row">{actions}</div>}
        </div>
        {lead && <p className="page__lead">{lead}</p>}
        {tabs && <TabLinks tabs={tabs.items} current={tabs.current} label={`Sections : ${title}`} />}
      </header>
      {children}
    </div>
  );
}

interface BoundaryState {
  error: Error | null;
}

/** Une page qui plante n'emporte pas l'application : on explique et on propose de recharger. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    reportIncident("interface", `Écran interrompu (${this.props.resetKey || "accueil"})`, `${error.message} ${info.componentStack?.slice(0, 300) ?? ""}`);
  }

  componentDidUpdate(previous: { resetKey: string }): void {
    if (previous.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <Page title="Cet écran a rencontré un problème" lead="Tes données sont intactes. L'incident est noté dans Réglages → Diagnostic.">
        <Alert tone="neg" title={this.state.error.message} />
        <div className="row">
          <Button variant="primary" icon={RotateCcw} onClick={() => this.setState({ error: null })}>
            Réessayer
          </Button>
          <Button onClick={() => window.location.reload()}>Recharger l'application</Button>
        </div>
      </Page>
    );
  }
}

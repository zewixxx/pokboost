import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";
import { cx } from "./cx";

interface DialogProps {
  title: string;
  onClose: () => void;
  wide?: boolean;
  /** Barre flottante en haut de l'écran : le contenu remplace l'en-tête, le titre ne sert qu'aux lecteurs d'écran. */
  bar?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}

/** Fenêtre modale native : focus piégé, Échap pour fermer, fond inactif. À monter quand elle doit s'ouvrir. */
export function Dialog({ title, onClose, wide, bar, footer, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    // jsdom ne connaît pas showModal : l'attribut suffit aux tests.
    if (dialog && !dialog.open) dialog.showModal ? dialog.showModal() : dialog.setAttribute("open", "");
  }, []);
  return (
    <dialog
      ref={ref}
      className={cx("dialog", wide && "dialog--wide", bar && "dialog--bar")}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => event.target === ref.current && onClose()}
    >
      {bar ? (
        <h2 id={titleId} className="sr-only">
          {title}
        </h2>
      ) : (
        <header className="dialog__head">
          <h2 id={titleId} className="dialog__title">
            {title}
          </h2>
          <Button variant="ghost" size="sm" icon={X} aria-label="Fermer" onClick={onClose} />
        </header>
      )}
      <div className="dialog__body">{children}</div>
      {footer && <footer className="dialog__foot">{footer}</footer>}
    </dialog>
  );
}

interface ConfirmProps {
  title: string;
  confirm: string;
  children: ReactNode;
  onConfirm: () => void;
  onClose: () => void;
}

/** Confirmation avant une action irréversible. */
export function Confirm({ title, confirm, children, onConfirm, onClose }: ConfirmProps) {
  return (
    <Dialog
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button
            variant="danger"
            onClick={() => {
              onClose();
              onConfirm();
            }}
          >
            {confirm}
          </Button>
        </>
      }
    >
      <div className="stack soft">{children}</div>
    </Dialog>
  );
}

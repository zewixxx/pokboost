import { Fragment } from "react";

/** Texte avec passages en **gras**. Rien d'autre n'est interprété. */
export function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split("**").map((part, i) => (i % 2 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{part}</Fragment>))}
    </>
  );
}

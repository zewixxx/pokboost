/**
 * Typographie française des textes de l'application, appliquée à la compilation : espaces insécables devant « : ; ! ? % »,
 * dans les guillemets et entre un nombre et son unité, apostrophes courbes. Les sources restent faciles à taper.
 * Chaque remplacement garde la longueur du texte : les positions dans le code ne bougent pas.
 */
import ts from "typescript";
import type { Plugin } from "vite";

const { StringLiteral, NoSubstitutionTemplateLiteral, TemplateHead, TemplateMiddle, TemplateTail, JsxText } = ts.SyntaxKind;
const TEXT = new Set([StringLiteral, NoSubstitutionTemplateLiteral, TemplateHead, TemplateMiddle, TemplateTail, JsxText]);

/** Les trois cas : devant une ponctuation double, après « , et entre un nombre (écrit ou calculé) et son unité. */
const SPACE = / (?=[:;!?%»](?![\w([\\]))|(?<=«) |(?<=[\d}]|^["'`]?) (?=(?:bb|€)(?!\p{L}))/gu;
const APOSTROPHE = /(?<=\p{L})'(?=[\p{L}«])/gu;

export function typeset(code: string, file: string): string {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, false, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const parts: string[] = [];
  let done = 0;
  const visit = (node: ts.Node): void => {
    if (TEXT.has(node.kind)) {
      const start = node.kind === JsxText ? node.pos : node.getStart(source);
      parts.push(code.slice(done, start), code.slice(start, node.end).replace(SPACE, "\u00a0").replace(APOSTROPHE, "’"));
      done = node.end;
    } else ts.forEachChild(node, visit);
  };
  visit(source);
  return parts.join("") + code.slice(done);
}

/** Les exemples d'historiques des tests viennent des rooms : ils restent tels quels. */
const EXCLUDED = /\/samples\.ts$/;

export function typography(): Plugin {
  return {
    name: "pokboost:typographie",
    enforce: "pre",
    transform(code, id) {
      const file = id.split("?")[0];
      if (!/\/(src|electron)\/.+\.tsx?$/.test(file) || EXCLUDED.test(file)) return null;
      return { code: typeset(code, file), map: null };
    },
  };
}

// @vitest-environment node
import { typeset } from "../typography";

const NB = "\u00a0";

describe("typographie française", () => {
  it("rend insécables les espaces devant « : ; ! ? % » et dans les guillemets", () => {
    expect(typeset('const a = "Prêt ? Oui : « 40 % » !";', "a.ts")).toBe(`const a = "Prêt${NB}? Oui${NB}: «${NB}40${NB}%${NB}»${NB}!";`);
  });

  it("garde un nombre et son unité ensemble, même calculé", () => {
    expect(typeset("const a = `${x} bb sur 100 bb, 5 €`;", "a.ts")).toBe(`const a = \`\${x}${NB}bb sur 100${NB}bb, 5${NB}€\`;`);
    expect(typeset("const a = <p>{x} bb</p>;", "a.tsx")).toBe(`const a = <p>{x}${NB}bb</p>;`);
  });

  it("courbe les apostrophes des textes", () => {
    expect(typeset('const a = "l\'équité d\'une main";', "a.ts")).toBe('const a = "l’équité d’une main";');
  });

  it("ne touche ni au code, ni aux commentaires, ni aux expressions régulières", () => {
    const code = "// l'as : 1 ?\nconst a = ok ? b : c % 2;\nconst r = /l'as : /;\ntype T = { a: string };";
    expect(typeset(code, "a.ts")).toBe(code);
  });

  it("garde la longueur du code", () => {
    const code = "const a = <p title=\"L'as : 5 %\">Combien ? {n} % de l'argent</p>;";
    expect(typeset(code, "a.tsx")).toHaveLength(code.length);
  });
});

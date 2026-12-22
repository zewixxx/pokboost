/** L'exercice « Rejouer mes erreurs », sur les mains de la session d'exemple. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { leakTitle } from "../../../core/analysis/leaks";
import { mistakesIn } from "../../../core/training/mistakes";
import { emptyMemory, MISTAKE_PREFIX } from "../../../core/training/memory";
import { loadExample } from "../../../data/example";
import { library, loadLibrary } from "../../../data/library";
import { training } from "../../../data/personal";
import { updateSettings } from "../../../data/settings";
import { MistakeDrill } from "../MistakeDrill";

beforeAll(async () => {
  Element.prototype.scrollIntoView = () => undefined;
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  // Les calculs se font ici dans le même fil : la précision rapide suffit, et le test reste court.
  updateSettings({ precision: "rapide" });
  await loadLibrary();
  await loadExample();
}, 120_000);
beforeEach(() => training.set(emptyMemory()));
afterEach(cleanup);

const answers = async () => within(await screen.findByRole("group", { name: "Réponses" }, { timeout: 60_000 })).getAllByRole("button");
const saved = () => Object.keys(training.get().items).filter((key) => key.startsWith(MISTAKE_PREFIX));
const all = () => mistakesIn(library.get().decisions.values(), emptyMemory());

describe("rejouer ses erreurs", () => {
  it("repose une vraie décision sans le verdict, puis montre le choix d'alors", async () => {
    render(<MistakeDrill leakId={null} />);
    const options = await answers();
    expect(options.length).toBeGreaterThan(1);
    expect(screen.getByText(/Que fais-tu \?/)).toBeInTheDocument();
    // Rien ne trahit la réponse avant de répondre.
    for (const hint of ["En vrai", "Le mieux", "Équité nécessaire"]) expect(screen.queryByText(hint)).toBeNull();

    fireEvent.click(options[0]);
    expect(await screen.findByText("En vrai")).toBeInTheDocument();
    expect(screen.getByText("Le mieux")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Revoir la main entière" })).toHaveAttribute("href", expect.stringMatching(/#\/mains\/exemple-/));
    // La première question est toujours une erreur : elle entre dans la répétition espacée.
    expect(saved()).toHaveLength(1);
    expect(training.get().topics.erreurs.seen).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: "Question suivante" }));
    await waitFor(() => expect(screen.queryByText("En vrai")).toBeNull());
    expect((await answers()).length).toBeGreaterThan(1);
  }, 120_000);

  it("va jusqu'au bilan, même quand il y a peu d'erreurs", async () => {
    const [first, second] = all().filter(({ decision }) => decision.street === "preflop");
    const later = Date.now() + 86_400_000;
    // Toutes les erreurs sont à jour, sauf deux : deux questions et un bon coup.
    training.set({ ...emptyMemory(), items: Object.fromEntries(all().filter(({ key }) => key !== first.key && key !== second.key).map(({ key }) => [key, { box: 3, due: later, seen: 1, good: 1 }])) });
    render(<MistakeDrill leakId={null} />);
    for (let i = 0; i < 3; i++) {
      fireEvent.click((await answers())[0]);
      const next = await screen.findByRole("button", { name: /Question suivante|Voir le bilan/ });
      expect(screen.getByText("En vrai")).toBeInTheDocument();
      fireEvent.click(next);
      if (/bilan/.test(next.textContent!)) break;
    }
    expect(await screen.findByText(/^Encore \d/)).toBeInTheDocument();
    expect(training.get().items[first.key]).toBeDefined();
    expect(training.get().items[second.key]).toBeDefined();
  }, 120_000);

  it("ne pose qu'une fuite à la fois quand on la travaille, et la nomme", async () => {
    const sizes = new Map<string, number>();
    for (const { leakId } of all()) sizes.set(leakId!, (sizes.get(leakId!) ?? 0) + 1);
    const [leak, size] = [...sizes].sort((a, b) => b[1] - a[1])[0];
    const some = mistakesIn(library.get().decisions.values(), emptyMemory(), leak);
    expect(some).toHaveLength(size);
    expect(size).toBeLessThan(all().length);
    render(<MistakeDrill leakId={leak} />);
    fireEvent.click((await answers())[0]);
    expect(screen.getByText(leakTitle(some[0].decision))).toBeInTheDocument();
    expect(some.map(({ key }) => key)).toContain(saved()[0]);
  }, 120_000);

  it("annonce la prochaine révision quand tout est à jour", async () => {
    const later = Date.now() + 3 * 86_400_000;
    training.set({ ...emptyMemory(), items: Object.fromEntries(all().map(({ key }, i) => [key, { box: i ? 3 : 5, due: later, seen: 2, good: 2 }])) });
    render(<MistakeDrill leakId={null} />);
    expect(await screen.findByText("Tout est à jour")).toBeInTheDocument();
    expect(screen.getByText(/arrive dans 3 jours\. 1 erreur acquise sur \d+\./)).toBeInTheDocument();
  });

  it("invite à importer quand il n'y a pas de mains", async () => {
    const state = library.get();
    act(() => library.set({ ...state, rows: [], decisions: new Map() }));
    render(<MistakeDrill leakId={null} />);
    expect(await screen.findByText("Importe d'abord tes mains")).toBeInTheDocument();
    act(() => library.set(state));
  });
});

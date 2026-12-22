/** Chaque écran s'ouvre sans erreur : d'abord vide, comme au premier lancement, puis avec la session d'exemple. */
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { LESSONS } from "../../core/courses";
import { loadExample } from "../../data/example";
import { incidents } from "../../data/incidents";
import { library } from "../../data/library";
import { DRILLS } from "../../features/training/drills";
import App from "../App";
import { ALL_ITEMS, SUBPAGES } from "../nav";

const ROUTES = [
  ...ALL_ITEMS.map((item) => item.to),
  ...SUBPAGES.map((item) => item.to),
  ...LESSONS.map((lesson) => `cours/${lesson.id}`),
  ...DRILLS.map((drill) => `entrainement/${drill.id}`),
];

// Ce que jsdom ne sait pas faire et que l'interface utilise.
beforeAll(() => {
  window.scrollTo = () => undefined;
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined })) as never;
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = () => undefined;
});

const problems = vi.spyOn(console, "error").mockImplementation(() => undefined);

async function open(route: string): Promise<string> {
  await act(async () => {
    window.location.hash = `#/${route}`;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
  const title = await waitFor(
    () => {
      // L'écran précédent reste en place tant que le suivant se charge.
      expect(screen.getByRole("main")).toHaveAttribute("aria-busy", "false");
      return screen.getByRole("heading", { level: 1 });
    },
    { timeout: 10_000 },
  );
  return title.textContent ?? "";
}

async function tour(routes: readonly string[]): Promise<Map<string, string>> {
  const titles = new Map<string, string>();
  render(<App />);
  for (const route of routes) {
    const title = await open(route);
    expect(title, route).not.toMatch(/problème|introuvable/);
    expect(title, route).not.toBe("");
    titles.set(route, title);
  }
  // Le titre suit bien le menu : chaque adresse a ouvert son propre écran.
  for (const { to, label } of ALL_ITEMS) if (to) expect(titles.get(to)).toBe(label);
  expect(problems.mock.calls.map((call) => String(call[0]).slice(0, 300))).toEqual([]);
  expect(incidents.get()).toEqual([]);
  cleanup();
  return titles;
}

describe("écrans", () => {
  it("s'ouvrent tous au premier lancement", async () => {
    const titles = await tour(ROUTES);
    for (const lesson of LESSONS) expect(titles.get(`cours/${lesson.id}`)).toBe(lesson.title);
    for (const drill of DRILLS) expect(titles.get(`entrainement/${drill.id}`)).toBe(drill.title);
  }, 120_000);

  it("s'ouvrent tous avec des mains", async () => {
    await loadExample();
    const { rows, players } = library.get();
    const worst = rows.reduce((a, b) => (Math.abs(b.net) > Math.abs(a.net) ? b : a));
    const titles = await tour([
      ...ALL_ITEMS.map((item) => item.to),
      ...SUBPAGES.map((item) => item.to),
      "mains?vue=toutes&source=exemple",
      `mains?session=${encodeURIComponent(worst.sessionId)}`,
      `mains/${encodeURIComponent(worst.id)}`,
      `adversaires/${encodeURIComponent([...players.keys()][0])}`,
    ]);
    expect(new Set(titles.values()).size).toBeGreaterThan(18);
  }, 120_000);
});

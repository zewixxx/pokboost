/** La barre Boost à l'écran : réponse sous les yeux, puis Entrée pour aller plus loin. (`\s` : l'espace devant « % » est insécable à la publication.) */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { settings, updateSettings } from "../../data/settings";
import { equityRequest } from "../../features/solver/request";
import { pushSpot, pushView } from "../../features/tournament/request";
import { Search } from "../Search";

const close = vi.fn();

beforeEach(() => {
  close.mockClear();
  window.location.hash = "";
  Element.prototype.scrollIntoView = () => undefined;
  render(<Search onClose={close} />);
});
afterEach(cleanup);

const field = () => screen.getByRole("combobox");
const ask = (text: string) => fireEvent.change(field(), { target: { value: text } });
const enter = () => act(() => void fireEvent.keyDown(field(), { key: "Enter" }));
const answer = () => screen.getByRole("region", { name: "Réponse" });

describe("barre Boost", () => {
  it("propose des exemples, qui remplissent la question d'un clic", () => {
    fireEvent.click(screen.getByRole("button", { name: "pot 30 mise 15" }));
    expect(field()).toHaveValue("pot 30 mise 15");
    expect(answer()).toHaveTextContent(/25\s%/);
    expect(answer()).toHaveTextContent(/3\s:\s1/);
  });

  it("calcule une équité, puis ouvre l'écran Équité déjà rempli", async () => {
    ask("as roi contre dames");
    await waitFor(() => expect(answer()).toHaveTextContent(/43,9\s%/), { timeout: 5000 });
    expect(answer()).toHaveTextContent("Calcul exact");
    enter();
    expect(close).toHaveBeenCalledOnce();
    expect(window.location.hash).toBe("#/equite");
    expect(equityRequest.get()).toEqual({ board: [], ranges: ["AK", "QQ"] });
  });

  it("montre les deux jeux quand la main assortie et la dépareillée ne se jouent pas pareil", () => {
    ask("K7");
    expect(answer()).toHaveTextContent("K7s");
    expect(answer()).toHaveTextContent("K7o");
  });

  it("donne le verdict de tapis ou passe, et le retrouve dans Tournoi", async () => {
    ask("K8s 10 bb petite blinde");
    await waitFor(() => expect(answer()).toHaveTextContent(/Tapis.*K8s\s:\s\+1,8/), { timeout: 8000 });
    enter();
    expect(window.location.hash).toBe("#/tournoi");
    expect(pushSpot.get()).toMatchObject({ players: 6, stack: 10 });
    expect(pushView.get()).toEqual({ kind: "pousser", hero: 4, villain: 0 });
  });

  it("définit un mot du poker, même mal écrit", () => {
    ask("cbet");
    expect(screen.getByRole("region", { name: "Définition" })).toHaveTextContent("Mise de continuation");
  });

  it("change un réglage sans quitter l'écran", () => {
    act(() => updateSettings({ theme: "sombre" }));
    ask("thème clair");
    enter();
    expect(settings.get().theme).toBe("clair");
    expect(window.location.hash).toBe("");
  });

  it("trouve un écran, et se laisse parcourir aux flèches", () => {
    ask("stat");
    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(field(), { key: "ArrowUp" });
    enter();
    expect(window.location.hash).toBe("#/stats");
  });

  it("explique quand deux joueurs auraient la même carte", async () => {
    ask("AhKh contre AhQd");
    await waitFor(() => expect(answer()).toHaveTextContent("une carte est en double"), { timeout: 5000 });
  });
});

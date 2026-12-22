/** Une room ouverte pendant que Pokboost tourne : alerte, bouton pour fermer, et rangement des tables. */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { roomsFrom } from "../../core/rooms/live";
import { checkRooms, openRooms } from "../../data/rooms";
import type { DesktopBridge } from "../../data/desktop";
import { TablesButton } from "../../features/tables/TablesButton";
import { RoomAlert } from "../RoomAlert";

const bridge = (open: string[]) => ({ openRooms: vi.fn(async () => open), rangeTables: vi.fn(async () => undefined), quit: vi.fn(async () => undefined) });
const withBridge = (open: string[]) => {
  const fake = bridge(open);
  window.pokboost = fake as unknown as DesktopBridge;
  return fake;
};

afterEach(() => {
  cleanup();
  delete window.pokboost;
  openRooms.set([]);
});

describe("reconnaissance des rooms", () => {
  it("reconnaît les logiciels par le nom de leur programme, sans confondre", () => {
    const ids = (...names: string[]) => roomsFrom(names).map((room) => room.id);
    expect(ids("Winamax.exe", "PokerStars.exe", "casino.exe")).toEqual(["winamax", "pokerstars", "pmu"]);
    expect(ids("GGnet.exe")).toEqual(["ggpoker"]);
    expect(ids("PokerStarsUpdate.exe", "PokerStarsUninstall.exe", "Pokboost.exe", "Range-tables.exe", "npmupdate.exe", "explorer.exe")).toEqual([]);
  });
});

describe("alerte", () => {
  it("prévient qu'une room est ouverte et propose de fermer Pokboost", async () => {
    const fake = withBridge(["winamax"]);
    render(<RoomAlert />);
    await act(checkRooms);
    expect(screen.getByText("Winamax est ouvert")).toBeInTheDocument();
    expect(screen.getByText(/interdit les solveurs/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fermer Pokboost" }));
    expect(fake.quit).toHaveBeenCalledOnce();
  });

  it("ne dit rien quand aucune room n'est ouverte, ni sur le site", async () => {
    withBridge([]);
    const { container } = render(<RoomAlert />);
    await act(checkRooms);
    expect(container).toBeEmptyDOMElement();
    delete window.pokboost;
    await act(checkRooms);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("ranger mes tables", () => {
  it("ouvre Range-tables depuis l'accueil, après explication", async () => {
    const fake = withBridge(["pokerstars"]);
    render(<TablesButton />);
    fireEvent.click(screen.getByRole("button", { name: "Ranger mes tables" }));
    expect(await screen.findByText(/Pokboost se ferme en même temps/)).toBeInTheDocument();
    expect(await screen.findByText(/PokerStars autorise les scripts de rangement/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ouvrir Range-tables/ }));
    await waitFor(() => expect(fake.rangeTables).toHaveBeenCalledOnce());
  });

  it("refuse à côté de GGPoker, qui interdit tout logiciel de poker", async () => {
    withBridge(["ggpoker"]);
    render(<TablesButton />);
    fireEvent.click(screen.getByRole("button", { name: "Ranger mes tables" }));
    expect(await screen.findByText("GGPoker est ouvert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ouvrir Range-tables/ })).toBeDisabled();
  });

  it("explique, sur le site, que le rangement demande la version Windows", () => {
    render(<TablesButton />);
    fireEvent.click(screen.getByRole("button", { name: "Ranger mes tables" }));
    expect(screen.getByRole("link", { name: /Télécharger pour Windows/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ouvrir Range-tables/ })).toBeNull();
  });
});

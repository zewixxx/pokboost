/** Pont vers la version Windows (Electron). Absent dans le navigateur : chaque écran prévoit ce cas. */
import type { DesktopBridge } from "../../electron/bridge";

export type { AiModelInfo, AiStatus, DesktopBridge, DesktopFile, FoundFolder, UpdateInfo } from "../../electron/bridge";

declare global {
  interface Window {
    pokboost?: DesktopBridge;
  }
}

export const desktop = (): DesktopBridge | null => window.pokboost ?? null;

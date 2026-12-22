/** Calcul lancé par un écran : relancé dès que la demande change, abandonné s'il est dépassé. */
import { useEffect, useRef, useState } from "react";
import { reportIncident } from "../data/incidents";
import { Cancelled, Channel } from "./engine";
import type { TaskInput, TaskName, TaskOutput } from "./tasks";

export interface TaskState<K extends TaskName> {
  /** Dernier calcul terminé, avec la demande à laquelle il répond. */
  done: { input: TaskInput<K>; output: TaskOutput<K> } | null;
  busy: boolean;
  failed: boolean;
}

/** `input` doit être mémorisé par l'appelant ; `null` met l'outil en attente. */
export function useTask<K extends TaskName>(name: K, input: TaskInput<K> | null, delay = 180): TaskState<K> {
  const channel = useRef<Channel | null>(null);
  const [state, setState] = useState<TaskState<K>>({ done: null, busy: input !== null, failed: false });
  useEffect(() => {
    if (input === null) {
      setState({ done: null, busy: false, failed: false });
      return;
    }
    let active = true;
    let running = false;
    setState((previous) => ({ ...previous, busy: true }));
    const timer = setTimeout(() => {
      running = true;
      channel.current ??= new Channel();
      channel.current
        .run(name, input)
        .then((output) => {
          running = false;
          if (active) setState({ done: { input, output }, busy: false, failed: false });
        })
        .catch((error: unknown) => {
          running = false;
          if (!active || error instanceof Cancelled) return;
          reportIncident("calcul", `Calcul interrompu (${name})`, error);
          setState({ done: null, busy: false, failed: true });
        });
    }, delay);
    return () => {
      active = false;
      clearTimeout(timer);
      if (running) channel.current?.stop();
    };
  }, [name, input, delay]);
  useEffect(() => () => channel.current?.stop(), []);
  return state;
}

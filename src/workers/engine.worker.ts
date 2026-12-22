import { tasks, type TaskName } from "./tasks";

interface Scope {
  onmessage: ((event: MessageEvent<{ id: number; name: TaskName; payload: never }>) => void) | null;
  postMessage(message: unknown): void;
}

const scope = self as unknown as Scope;

scope.onmessage = ({ data: { id, name, payload } }) => {
  try {
    const run = tasks[name] as (payload: never, progress: (value: unknown) => void) => unknown;
    scope.postMessage({ id, result: run(payload, (progress) => scope.postMessage({ id, progress })) });
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};

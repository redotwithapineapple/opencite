export type ToastTone = "info" | "success" | "error";

export interface ToastMessage {
  id: number;
  message: string;
  tone: ToastTone;
}

type Listener = (toast: ToastMessage) => void;
const listeners = new Set<Listener>();

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function toast(message: string, tone: ToastTone = "info"): void {
  const entry: ToastMessage = { id: Date.now() + Math.random(), message, tone };
  listeners.forEach((listener) => listener(entry));
}

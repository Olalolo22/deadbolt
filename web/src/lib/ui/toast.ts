// A tiny store behind the Toast live region. `toast("…")` works from anywhere on the client.
export interface ToastState {
  message: string;
  show: boolean;
}

const SHOW_MS = 2600;
const CLEAR_MS = 3000; // after the fade, so the live region is empty again

let state: ToastState = { message: "", show: false };
const listeners = new Set<() => void>();
let hideTimer: ReturnType<typeof setTimeout> | undefined;
let clearTimer: ReturnType<typeof setTimeout> | undefined;

function set(next: ToastState) {
  state = next;
  listeners.forEach((l) => l());
}

export function toast(message: string): void {
  clearTimeout(hideTimer);
  clearTimeout(clearTimer);
  set({ message, show: true });
  hideTimer = setTimeout(() => set({ message: state.message, show: false }), SHOW_MS);
  clearTimer = setTimeout(() => set({ message: "", show: false }), CLEAR_MS);
}

export const subscribeToast = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const getToast = (): ToastState => state;
const SERVER: ToastState = { message: "", show: false };
export const getServerToast = (): ToastState => SERVER;

import { useSyncExternalStore } from "react";

const query = "(pointer: coarse)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(query);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

/** True on phones and tablets (finger, not mouse). Server render assumes a mouse. */
export const useTouch = () => useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);

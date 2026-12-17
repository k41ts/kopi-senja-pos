"use client";

import { useSyncExternalStore } from "react";

/** true/false mengikuti media query, ikut berubah saat jendela di-resize. Server: anggap layar lebar. */
export function useMediaQuery(q: string) {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(q);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(q).matches,
    () => true,
  );
}

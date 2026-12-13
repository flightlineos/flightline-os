"use client";

import { useEffect } from "react";

/** Registers /sw.js on every page so FlightLine can be installed and receive notifications. */
export default function RegisterServiceWorker() {
  useEffect(() => {
    if ("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  return null;
}

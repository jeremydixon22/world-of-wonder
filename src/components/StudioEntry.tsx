import { useEffect, useState } from "react";
import App from "../App";
import { fetchDeviceLock } from "../lib/api";
import { AdultGate } from "./AdultGate";

/** Sends a browser that a parent has locked straight to KidZone. */
export function StudioEntry() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    const check = () =>
      fetchDeviceLock()
        .then((lock) => {
          if (!active) return;
          if (lock.locked) window.location.replace(lock.kidzoneUrl);
          else setReady(true);
        })
        // If the check cannot run, the server still refuses a locked browser
        .catch(() => active && setReady(true));

    // Tabs that were already open, or restored with Back, are checked again
    const onVisible = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
    };
  }, []);

  if (!ready) return <main className="adult-gate" aria-busy="true" />;
  return (
    <AdultGate>
      <App />
    </AdultGate>
  );
}

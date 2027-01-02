import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AdultGate } from "./components/AdultGate";
import { KidZoneViewer } from "./components/KidZoneViewer";
import "./styles.css";

function resolveRootView() {
  const host = window.location.hostname.toLowerCase();
  const path = window.location.pathname;
  const match = path.match(/^\/p\/([a-z0-9]{10,24})\/?$/);

  // kidzone.worldofwonder.app (or /p/<id>) mounts ONLY the isolated read-only viewer —
  // never the AdultGate creation studio or any Gemini API controls.
  if (host.startsWith("kidzone.") || match) {
    return <KidZoneViewer presentationId={match ? match[1] : null} />;
  }

  return (
    <AdultGate>
      <App />
    </AdultGate>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>{resolveRootView()}</StrictMode>,
);

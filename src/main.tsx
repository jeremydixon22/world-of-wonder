import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { AdultGate } from "./components/AdultGate";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AdultGate>
      <App />
    </AdultGate>
  </StrictMode>,
);

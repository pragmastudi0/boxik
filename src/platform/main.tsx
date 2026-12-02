import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PlatformRoot } from "@/platform/PlatformRoot";
import "@/styles/globals.css";

const rootElement = document.getElementById("platform-root");
if (!rootElement) {
  throw new Error("No se encontró el contenedor #platform-root.");
}

createRoot(rootElement).render(
  <StrictMode>
    <PlatformRoot />
  </StrictMode>,
);

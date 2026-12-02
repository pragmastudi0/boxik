import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RootApp } from "@/app/RootApp";
import "@/styles/globals.css";

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("No se encontró el contenedor #root.");
}

createRoot(rootElement).render(
  <StrictMode>
    <RootApp />
  </StrictMode>,
);

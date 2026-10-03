import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import ErrorBoundary from "./components/ErrorBoundary";
import { installInputGuards } from "./lib/inputGuards";
import "./index.css";

// Wheel/spinner-proof number boxes and spreadsheet keys in tables, app-wide.
installInputGuards();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

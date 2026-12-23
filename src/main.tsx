import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { applyAppearance, loadAppearance } from "@/lib/appearance";

applyAppearance(loadAppearance());

createRoot(document.getElementById("root")!).render(<App />);

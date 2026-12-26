import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "@fontsource-variable/cinzel/wght.css";
import "@fontsource-variable/alegreya/wght.css";
import "@fontsource-variable/alegreya/wght-italic.css";
import "@fontsource/alegreya-sans/400.css";
import "@fontsource/alegreya-sans/500.css";
import "@fontsource/alegreya-sans/700.css";
import "./index.css";

createRoot(document.getElementById("root")!).render(<App />);

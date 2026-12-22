import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "@fontsource/el-messiri/500.css";
import "@fontsource/el-messiri/600.css";
import "@fontsource-variable/instrument-sans/wght.css";
import "@fontsource-variable/literata/opsz.css";
import "@fontsource-variable/literata/opsz-italic.css";
import "./index.css";

createRoot(document.getElementById("root")!).render(<App />);

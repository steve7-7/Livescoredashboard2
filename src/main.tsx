import { createRoot } from "react-dom/client";
import App from "./app/App.tsx";
import { VercelObservability } from "./app/components/VercelObservability.tsx";
import "./styles/index.css";

createRoot(document.getElementById("root")!).render(
  <>
    <App />
    {/* Web Analytics + Speed Insights. Reports only from a production build;
        see the component for why. Rendered as a sibling of <App /> so the app's
        error boundary covers the app and not the reporting. */}
    <VercelObservability />
  </>
);

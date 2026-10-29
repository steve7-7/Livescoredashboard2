import { createRoot } from "react-dom/client";
import App from "./app/App.tsx";
import { VercelObservability } from "./app/components/VercelObservability.tsx";
import { Toaster } from "./app/components/ui/sonner.tsx";
import "./styles/index.css";

createRoot(document.getElementById("root")!).render(
  <>
    <App />
    {/* Web Analytics + Speed Insights. Reports only from a production build;
        see the component for why. Rendered as a sibling of <App /> so the app's
        error boundary covers the app and not the reporting. */}
    <VercelObservability />
    {/* Toast outlet. `sonner` was a dependency but nothing rendered its host,
        so every `toast()` call in the app resolved to nothing. Mounted at the
        entry rather than inside a page so the many component tests that render
        pages in jsdom (which has no `matchMedia`) are unaffected. */}
    <Toaster position="top-center" richColors />
  </>
);

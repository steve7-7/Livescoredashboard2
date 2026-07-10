import { createBrowserRouter } from "react-router";
import { MatchDetail } from "./components/MatchDetail";
import AppLayout from "./components/sports/AppLayout";

export const router = createBrowserRouter([
  {
    path: "/",
    Component: AppLayout,
  },
  {
    path: "/match/:id",
    Component: MatchDetail,
  },
]);

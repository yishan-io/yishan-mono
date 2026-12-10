import { useNavigate } from "react-router-dom";
import { ToolSetupView } from "./ToolSetupView";

/** The tool setup opened again later (app menu, Settings); finishing or skipping goes back to the workspace. */
export function ToolSetupRoute() {
  const navigate = useNavigate();
  return <ToolSetupView onDone={() => navigate("/")} />;
}

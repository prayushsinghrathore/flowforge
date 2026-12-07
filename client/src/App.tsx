import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import { IdentityProvider, useIdentity } from "./contexts/IdentityContext";
import FoundationHome from "./pages/FoundationHome";
import WorkflowEditorPage from "./pages/WorkflowEditorPage";
import AuthWorkshop from "./pages/AuthWorkshop";
import { LoaderCircle } from "lucide-react";
import PasswordResetPage from "./pages/PasswordResetPage";

function Router() {
  const { user, activeWorkspace, loading } = useIdentity();
  if (window.location.pathname === "/reset-password") return <PasswordResetPage />;
  if (loading) return <div className="identity-loading"><LoaderCircle className="is-spinning" size={20} /> Opening FlowForge…</div>;
  if (!user || !activeWorkspace) return <AuthWorkshop />;
  return (
    <Switch>
      <Route path={"/workflows/:id"}>{params => <WorkflowEditorPage workflowId={params.id} />}</Route>
      <Route path={"/"} component={FoundationHome} />
      <Route path={"/404"} component={NotFound} />
      {/* Final fallback route */}
      <Route component={NotFound} />
    </Switch>
  );
}

// NOTE: About Theme
// - First choose a default theme according to your design style (dark or light bg), than change color palette in index.css
//   to keep consistent foreground/background color across components
// - If you want to make theme switchable, pass `switchable` ThemeProvider and use `useTheme` hook

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light">
        <IdentityProvider><Router /></IdentityProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;

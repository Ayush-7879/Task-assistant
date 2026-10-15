import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import Loader from "./ui/3d-box-loader-animation.jsx";

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    // Full-page loader while the app checks the saved login on start.
    return (
      <div role="status" aria-label="Loading" className="flex min-h-dvh items-center justify-center bg-canvas">
        <Loader size={0.6} background="var(--color-canvas)" color="var(--color-brand)" />
      </div>
    );
  }
  return user ? children : <Navigate to="/login" replace />;
}

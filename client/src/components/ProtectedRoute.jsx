import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return <div className="min-h-dvh flex items-center justify-center bg-canvas text-muted">Loading...</div>;
  }
  return user ? children : <Navigate to="/login" replace />;
}

import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../shared/context/AuthContext';

function ProtectedRoute({ children }) {
  const { session, loading, authError, retryAuth } = useAuth();
  const location = useLocation();
  if (loading) return <div className="admin-loading" role="status">Verifying staff session…</div>;
  if (authError) {
    return <div className="admin-loading" role="alert">
      <p>{authError}</p>
      <button className="admin-button" type="button" onClick={retryAuth}>Retry</button>
    </div>;
  }
  return session ? children : <Navigate to="/admin/login" replace state={{ from: location }} />;
}

export default ProtectedRoute;

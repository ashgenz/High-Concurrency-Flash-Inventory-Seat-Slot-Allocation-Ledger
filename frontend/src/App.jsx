import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';

import Navbar from './components/Navbar';
import HomePage from './pages/HomePage';
import DashboardPage from './pages/trafficSimulation&Mgmt.jsx';
import ColdplayPage from './pages/ColdplayPage';
import AirplanePage from './pages/AirplanePage';
import CinemaPage from './pages/CinemaPage';

import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import AuthProvider from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';

export default function App() {
  return (
      <BrowserRouter>
        <AuthProvider>
          <div className="app-shell">
            <Navbar />

            <main className="container">
              <Routes>
                {/* Public routes */}
                <Route path="/" element={<HomePage />} />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />

                {/* Protected routes */}
                <Route
                    path="/coldplay"
                    element={
                      <ProtectedRoute>
                        <ColdplayPage />
                      </ProtectedRoute>
                    }
                />

                <Route
                    path="/cinema"
                    element={
                      <ProtectedRoute>
                        <CinemaPage />
                      </ProtectedRoute>
                    }
                />

                <Route
                    path="/airplane"
                    element={
                      <ProtectedRoute>
                        <AirplanePage />
                      </ProtectedRoute>
                    }
                />
              </Routes>
            </main>
          </div>
        </AuthProvider>
      </BrowserRouter>
  );
}

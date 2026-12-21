import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import HomePage from './pages/HomePage';
import DashboardPage from './pages/trafficSimulation&Mgmt';
import ColdplayPage from './pages/ColdplayPage';
import AirplanePage from './pages/AirplanePage';

export default function App() {
  return (
    <BrowserRouter>
      <div className="app-shell min-h-screen pl-16">
        <Navbar />
        <main className="container min-w-0">
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/coldplay" element={<ColdplayPage />} />
            <Route path="/airplane" element={<AirplanePage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
import React from 'react';
import { NavLink } from 'react-router-dom';

export default function Navbar() {
  return (
    <header className="topbar">
      <div className="brand">
        <span>FlashLedger</span>
        <span className="brand-badge">PS-02 • Shared Global State</span>
      </div>
      <nav className="nav-links" aria-label="Primary Navigation">
        <NavLink
          to="/"
          end
          className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
        >
          Home
        </NavLink>
        <NavLink
          to="/dashboard"
          className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
        >
          Dashboard
        </NavLink>
        <NavLink
          to="/coldplay"
          className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
        >
          Coldplay Tickets
        </NavLink>
        <NavLink
          to="/airplane"
          className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
        >
          Airplane Tickets
        </NavLink>
      </nav>
    </header>
  );
}

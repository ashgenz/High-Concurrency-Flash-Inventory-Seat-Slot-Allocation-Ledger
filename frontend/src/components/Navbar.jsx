import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Home,
  LayoutDashboard,
  Ticket,
  Plane,
  Film,
  Zap,
  LogIn,
  UserPlus,
  LogOut,
  User
} from 'lucide-react';

import { useAuth } from '../context/AuthContext';

const items = [
  { to: '/', label: 'Home', Icon: Home, end: true },
  { to: '/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { to: '/coldplay', label: 'Coldplay Tickets', Icon: Ticket },
  { to: '/airplane', label: 'Airplane Tickets', Icon: Plane },
  { to: '/cinema', label: 'Cinema Tickets', Icon: Film },
];

export default function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
      <aside
          aria-label="Primary Navigation"
          className="group fixed top-0 left-0 z-40 h-screen w-16 hover:w-64 transition-[width] duration-200 ease-out bg-slate-950 text-slate-100 border-r border-slate-800 flex flex-col py-4 overflow-hidden"
      >
        <div className="px-4 pb-4 border-b border-slate-800 flex items-center gap-3 whitespace-nowrap">
        <span className="h-8 w-8 shrink-0 rounded-md bg-indigo-600 flex items-center justify-center">
          <Zap className="h-4 w-4 text-white" />
        </span>

          <div className="opacity-0 group-hover:opacity-100 transition-opacity duration-150">
            <div className="text-sm font-semibold leading-tight">FlashLedger</div>
            <div className="text-[11px] text-slate-400 leading-tight">
              PS-02 • Shared Global State
            </div>
          </div>
        </div>

        <nav className="mt-3 flex flex-col gap-1 px-2">
          {items.map(({ to, label, Icon, end }) => (
              <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                      `flex items-center gap-3 px-2.5 py-2.5 rounded-md text-sm whitespace-nowrap transition-colors ${
                          isActive
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                      }`
                  }
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150">
              {label}
            </span>
              </NavLink>
          ))}
        </nav>

        <div className="mt-auto px-2 pt-3 border-t border-slate-800 flex flex-col gap-1">

          {isAuthenticated ? (
              <>
                <div className="flex items-center gap-3 px-2.5 py-2.5 whitespace-nowrap text-slate-300">
                  <User className="h-5 w-5 shrink-0" />
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150 text-sm">
                {user?.name}
              </span>
                </div>

                <button
                    onClick={handleLogout}
                    className="flex items-center gap-3 px-2.5 py-2.5 rounded-md text-sm whitespace-nowrap text-slate-300 hover:bg-red-600/20 hover:text-red-400 transition-colors"
                >
                  <LogOut className="h-5 w-5 shrink-0" />
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                Logout
              </span>
                </button>
              </>
          ) : (
              <>
                <NavLink
                    to="/login"
                    className="flex items-center gap-3 px-2.5 py-2.5 rounded-md text-sm whitespace-nowrap text-slate-300 hover:bg-slate-800/80 hover:text-white"
                >
                  <LogIn className="h-5 w-5 shrink-0" />
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                Login
              </span>
                </NavLink>

                <NavLink
                    to="/register"
                    className="flex items-center gap-3 px-2.5 py-2.5 rounded-md text-sm whitespace-nowrap text-slate-300 hover:bg-slate-800/80 hover:text-white"
                >
                  <UserPlus className="h-5 w-5 shrink-0" />
                  <span className="opacity-0 group-hover:opacity-100 transition-opacity duration-150">
                Register
              </span>
                </NavLink>
              </>
          )}

        </div>
      </aside>
  );
}

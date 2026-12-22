import React, { createContext, useContext, useState } from 'react';

const AuthContext = createContext(null);

export default function AuthProvider({ children }) {

    const [user, setUser] = useState(() => {
        const savedUser = localStorage.getItem('user');

        try {
            return savedUser ? JSON.parse(savedUser) : null;
        } catch {
            localStorage.removeItem('user');
            return null;
        }
    });

    const login = (userData) => {
        const updatedUser = {
            ...userData
        };

        localStorage.setItem('user', JSON.stringify(updatedUser));

        if (updatedUser.token) {
            localStorage.setItem('token', updatedUser.token);
        }

        setUser(updatedUser);
    };

    const logout = () => {
        localStorage.removeItem('user');
        localStorage.removeItem('token');
        setUser(null);
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                isAuthenticated: !!user,
                login,
                logout
            }}
        >
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    return useContext(AuthContext);
}

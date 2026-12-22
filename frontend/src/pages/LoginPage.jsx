
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    Mail, Lock, Eye, EyeOff, Zap, ArrowRight
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { loginUser } from '../services/authApi';

export default function LoginPage() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [remember, setRemember] = useState(true);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const { login } = useAuth();
    const navigate = useNavigate();

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const data = await loginUser({
                email: email.trim(),
                password
            });

            // Supports a flat response or a response containing user details.
            const userData = data.user || data;

            login({
                name: userData.name,
                email: userData.email || email.trim(),
                role: userData.role,
                token: data.token || data.accessToken || userData.token
            });

            navigate('/coldplay');

        } catch (err) {
            setError(
                err.message || 'Invalid email or password. Please try again.'
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-[85vh] flex items-center justify-center px-4 py-10">
            <div className="w-full max-w-md">

                <div className="text-center mb-8">
                    <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-indigo-600 shadow-lg shadow-indigo-600/30 mb-4">
                        <Zap className="text-white h-7 w-7" />
                    </div>

                    <h1 className="text-3xl font-bold text-white">
                        Welcome Back!
                    </h1>

                    <p className="text-slate-400 mt-2">
                        Login to continue your FlashLedger journey.
                    </p>
                </div>

                <div className="bg-slate-900/90 border border-slate-700 rounded-2xl p-7 shadow-2xl">

                    <h2 className="text-xl font-semibold text-white mb-6">
                        Sign In
                    </h2>

                    <form onSubmit={handleSubmit} className="space-y-5">

                        <div>
                            <label className="block text-sm text-slate-300 mb-2">
                                Email Address
                            </label>

                            <div className="relative">
                                <Mail className="absolute left-3 top-3.5 h-5 w-5 text-slate-500" />

                                <input
                                    type="email"
                                    placeholder="you@example.com"
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    required
                                    className="w-full bg-slate-800 border border-slate-700 rounded-xl py-3 pl-11 pr-4 text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition"
                                />
                            </div>
                        </div>

                        <div>
                            <label className="block text-sm text-slate-300 mb-2">
                                Password
                            </label>

                            <div className="relative">
                                <Lock className="absolute left-3 top-3.5 h-5 w-5 text-slate-500" />

                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    placeholder="Enter your password"
                                    value={password}
                                    onChange={e => setPassword(e.target.value)}
                                    required
                                    className="w-full bg-slate-800 border border-slate-700 rounded-xl py-3 pl-11 pr-12 text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition"
                                />

                                <button
                                    type="button"
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute right-3 top-3.5 text-slate-400 hover:text-white"
                                >
                                    {showPassword
                                        ? <EyeOff size={20} />
                                        : <Eye size={20} />
                                    }
                                </button>
                            </div>
                        </div>

                        <div className="flex items-center justify-between text-sm">
                            <label className="flex items-center gap-2 text-slate-400 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={remember}
                                    onChange={e => setRemember(e.target.checked)}
                                    className="accent-indigo-500"
                                />
                                Remember me
                            </label>

                            <span className="text-indigo-400 text-xs">
                                Secure Login
                            </span>
                        </div>

                        {error && (
                            <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg p-3">
                                {error}
                            </p>
                        )}

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-semibold py-3 rounded-xl transition-all duration-200 hover:shadow-lg hover:shadow-indigo-600/30"
                        >
                            {loading ? 'Signing In...' : 'Login to Account'}
                            {!loading && <ArrowRight size={19} />}
                        </button>

                    </form>

                    <div className="mt-6 text-center text-sm text-slate-400">
                        Don't have an account?{' '}
                        <Link
                            to="/register"
                            className="text-indigo-400 font-semibold hover:text-indigo-300"
                        >
                            Create Account
                        </Link>
                    </div>
                </div>

                <p className="text-center text-xs text-slate-500 mt-6">
                    © 2026 FlashLedger. All rights reserved.
                </p>
            </div>
        </div>
    );
}

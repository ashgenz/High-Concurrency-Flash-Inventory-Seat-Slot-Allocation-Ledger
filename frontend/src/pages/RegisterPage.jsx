
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import {
    User as UserIcon,
    Mail as MailIcon,
    Lock as LockIcon,
    Eye as EyeIcon,
    EyeOff as EyeOffIcon,
    Zap as ZapIcon,
    ArrowRight as ArrowRightIcon,
    Phone as PhoneIcon
} from 'lucide-react';

import { registerUser } from '../services/authApi';

export default function RegisterPage() {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const [showPassword, setShowPassword] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);

    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const navigate = useNavigate();

    const strength = [
        password.length >= 8,
        /[A-Z]/.test(password),
        /[0-9]/.test(password),
        /[^A-Za-z0-9]/.test(password)
    ].filter(Boolean).length;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');

        if (!/^[6-9]\d{9}$/.test(phone)) {
            setError('Please enter a valid 10-digit Indian mobile number.');
            return;
        }

        if (password.length < 6) {
            setError('Password must be at least 6 characters long.');
            return;
        }

        if (password !== confirmPassword) {
            setError('Passwords do not match!');
            return;
        }

        try {
            setLoading(true);

            await registerUser({
                name: name.trim(),
                email: email.trim(),
                phone: phone,
                password: password
            });

            alert('Account created successfully! Please login.');
            navigate('/login');

        } catch (err) {
            setError(
                err.message || 'Registration failed. Please try again.'
            );
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="min-h-[85vh] flex items-center justify-center px-4 py-10">
            <div className="w-full max-w-md">

                {/* Header */}
                <div className="text-center mb-7">
                    <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-indigo-600 shadow-lg shadow-indigo-600/30 mb-4">
                        <ZapIcon className="text-white h-7 w-7" />
                    </div>

                    <h1 className="text-3xl font-bold text-white">
                        Create Account
                    </h1>

                    <p className="text-slate-400 mt-2">
                        Join FlashLedger and start booking.
                    </p>
                </div>

                <div className="bg-slate-900/90 border border-slate-700 rounded-2xl p-7 shadow-2xl">

                    <h2 className="text-xl font-semibold text-white mb-6">
                        Sign Up
                    </h2>

                    <form onSubmit={handleSubmit} className="space-y-4">

                        {/* Full Name */}
                        <div>
                            <label className="block text-sm text-slate-300 mb-2">
                                Full Name
                            </label>

                            <div className="relative">
                                <UserIcon className="absolute left-3 top-3.5 h-5 w-5 text-slate-500" />

                                <input
                                    type="text"
                                    placeholder="Enter your full name"
                                    value={name}
                                    onChange={e => setName(e.target.value)}
                                    required
                                    className="w-full bg-slate-800 border border-slate-700 rounded-xl py-3 pl-11 pr-4 text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition"
                                />
                            </div>
                        </div>

                        {/* Email */}
                        <div>
                            <label className="block text-sm text-slate-300 mb-2">
                                Email Address
                            </label>

                            <div className="relative">
                                <MailIcon className="absolute left-3 top-3.5 h-5 w-5 text-slate-500" />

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

                        {/* Phone Number */}
                        <div>
                            <label className="block text-sm text-slate-300 mb-2">
                                Phone Number
                            </label>

                            <div className="relative">
                                <PhoneIcon className="absolute left-3 top-3.5 h-5 w-5 text-slate-500" />

                                <input
                                    type="tel"
                                    placeholder="Enter 10-digit mobile number"
                                    value={phone}
                                    onChange={e =>
                                        setPhone(
                                            e.target.value
                                                .replace(/\D/g, '')
                                                .slice(0, 10)
                                        )
                                    }
                                    pattern="[6-9][0-9]{9}"
                                    title="Enter a valid 10-digit Indian mobile number"
                                    required
                                    className="w-full bg-slate-800 border border-slate-700 rounded-xl py-3 pl-11 pr-4 text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition"
                                />
                            </div>
                        </div>

                        {/* Password */}
                        <div>
                            <label className="block text-sm text-slate-300 mb-2">
                                Password
                            </label>

                            <div className="relative">
                                <LockIcon className="absolute left-3 top-3.5 h-5 w-5 text-slate-500" />

                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    placeholder="Create a strong password"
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
                                        ? <EyeOffIcon size={20} />
                                        : <EyeIcon size={20} />
                                    }
                                </button>
                            </div>

                            {/* Password Strength */}
                            <div className="flex gap-1 mt-2">
                                {[1, 2, 3, 4].map(level => (
                                    <div
                                        key={level}
                                        className={`h-1.5 flex-1 rounded-full ${
                                            strength >= level
                                                ? strength <= 2
                                                    ? 'bg-yellow-500'
                                                    : strength === 3
                                                        ? 'bg-blue-500'
                                                        : 'bg-green-500'
                                                : 'bg-slate-700'
                                        }`}
                                    />
                                ))}
                            </div>

                            <p className="text-xs text-slate-500 mt-1">
                                Password strength: {
                                strength === 0
                                    ? 'Not entered'
                                    : strength <= 2
                                        ? 'Weak'
                                        : strength === 3
                                            ? 'Good'
                                            : 'Strong'
                            }
                            </p>
                        </div>

                        {/* Confirm Password */}
                        <div>
                            <label className="block text-sm text-slate-300 mb-2">
                                Confirm Password
                            </label>

                            <div className="relative">
                                <LockIcon className="absolute left-3 top-3.5 h-5 w-5 text-slate-500" />

                                <input
                                    type={showConfirm ? 'text' : 'password'}
                                    placeholder="Re-enter your password"
                                    value={confirmPassword}
                                    onChange={e => setConfirmPassword(e.target.value)}
                                    required
                                    className="w-full bg-slate-800 border border-slate-700 rounded-xl py-3 pl-11 pr-12 text-white outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition"
                                />

                                <button
                                    type="button"
                                    onClick={() => setShowConfirm(!showConfirm)}
                                    className="absolute right-3 top-3.5 text-slate-400 hover:text-white"
                                >
                                    {showConfirm
                                        ? <EyeOffIcon size={20} />
                                        : <EyeIcon size={20} />
                                    }
                                </button>
                            </div>
                        </div>

                        {/* Error Message */}
                        {error && (
                            <p className="text-red-400 text-sm bg-red-500/10 border border-red-500/20 rounded-lg p-3">
                                {error}
                            </p>
                        )}

                        {/* Submit Button */}
                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white font-semibold py-3 rounded-xl transition-all duration-200 hover:shadow-lg hover:shadow-indigo-600/30"
                        >
                            {loading
                                ? 'Creating Account...'
                                : 'Create My Account'
                            }

                            {!loading && <ArrowRightIcon size={19} />}
                        </button>

                    </form>

                    <div className="mt-6 text-center text-sm text-slate-400">
                        Already have an account?{' '}

                        <Link
                            to="/login"
                            className="text-indigo-400 font-semibold hover:text-indigo-300"
                        >
                            Login
                        </Link>
                    </div>

                </div>
            </div>
        </div>
    );
}

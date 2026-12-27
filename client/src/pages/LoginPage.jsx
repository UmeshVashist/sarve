import React, { useState } from 'react';
import {
  Lock, User, Eye, EyeOff, ShieldCheck, AlertCircle, ArrowRight,
  Mail, KeyRound, CheckCircle2, ArrowLeft, RefreshCw
} from 'lucide-react';
import { API_BASE_URL } from '../config';

export default function LoginPage({ onLoginSuccess }) {
  const [mode, setMode] = useState('login'); // 'login' | 'forgot'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [loading, setLoading] = useState(false);

  // Forgot Password State
  const [forgotStep, setForgotStep] = useState(1); // 1: identifier, 2: OTP + new password
  const [identifier, setIdentifier] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPwd, setShowNewPwd] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanUser = username.trim().toLowerCase();
    if (cleanUser === 'sarve') {
      setError('Invalid Username or Password! Please use correct credentials.');
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();

      if (data.success) {
        onLoginSuccess(data.user);
      } else {
        setError(data.message || 'Invalid username or password!');
      }
    } catch (err) {
      // Fallback local check if offline (ONLY case-insensitive meet)
      if (cleanUser === 'meet' && password === 'New@1020') {
        onLoginSuccess({ username: 'meet', email: '', role: 'Administrator', displayName: 'Survey Admin' });
      } else {
        setError('Server connection failed or invalid credentials. Check if backend is running.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSendForgotOtp = async (e) => {
    if (e) e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!identifier.trim()) {
      setError('Kripya apna Username ya registered Gmail enter karein.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/forgot-password/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim() })
      });
      const data = await res.json();
      if (data.success) {
        setMaskedEmail(data.maskedEmail || '');
        setForgotStep(2);
        setSuccessMsg(data.message || 'OTP aapke Gmail par bhej diya gaya hai.');
      } else {
        setError(data.message || 'OTP send karne me error aaya.');
      }
    } catch (err) {
      setError('Server connection failed while sending OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!otp.trim()) {
      setError('Kripya Gmail par aaya 6-digit OTP enter karein.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password kam se kam 6 characters ka hona chahiye.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password aur Confirm password match nahi kar rahe.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/forgot-password/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          otp: otp.trim(),
          newPassword
        })
      });
      const data = await res.json();
      if (data.success) {
        setMode('login');
        setForgotStep(1);
        setOtp('');
        setNewPassword('');
        setConfirmPassword('');
        setPassword('');
        setSuccessMsg(data.message || 'Password reset successful! Ab login karein.');
      } else {
        setError(data.message || 'Password reset failed.');
      }
    } catch (err) {
      setError('Server connection failed while resetting password.');
    } finally {
      setLoading(false);
    }
  };

  const openForgotMode = () => {
    setMode('forgot');
    setForgotStep(1);
    setIdentifier(username.trim());
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    setSuccessMsg('');
  };

  const backToLogin = () => {
    setMode('login');
    setForgotStep(1);
    setError('');
    setSuccessMsg('');
  };

  return (
    <div className="login-wrapper">
      <div className="login-card animate-slide-up">
        <div className="login-header">
          <div className="login-icon-box">
            {mode === 'login' ? <ShieldCheck size={32} /> : <KeyRound size={32} />}
          </div>
          <h1 className="login-title">
            {mode === 'login' ? 'Survey Portal Login' : 'Forgot Password'}
          </h1>
          <p className="login-desc">
            {mode === 'login'
              ? 'Sign in to access Prison & Advocate Survey Portals'
              : 'Verify via Gmail OTP to reset your portal password'}
          </p>
        </div>

        {error && (
          <div className="error-banner animate-fade-in">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div
            className="animate-fade-in"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '12px 14px',
              borderRadius: '10px',
              background: '#ECFDF5',
              border: '1px solid #A7F3D0',
              color: '#065F46',
              fontSize: '13.5px',
              fontWeight: 600,
              marginBottom: '16px'
            }}
          >
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
            <span>{successMsg}</span>
          </div>
        )}

        {mode === 'login' ? (
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label">Username</label>
              <div className="input-with-icon">
                <User size={18} className="input-icon" />
                <input
                  type="text"
                  className="form-control"
                  placeholder="Enter username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  autoFocus
                />
              </div>
            </div>

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label className="form-label" style={{ marginBottom: 0 }}>Password</label>
                <button
                  type="button"
                  onClick={openForgotMode}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    fontSize: '12.5px',
                    fontWeight: 700,
                    color: '#2563EB',
                    cursor: 'pointer'
                  }}
                >
                  Forgot Password?
                </button>
              </div>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-control"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="btn-toggle-pwd"
                  onClick={() => setShowPassword(!showPassword)}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn-primary-coral" disabled={loading} style={{ marginTop: '22px' }}>
              <span>{loading ? 'Authenticating...' : 'Sign In to Portal'}</span>
              <ArrowRight size={18} />
            </button>
          </form>
        ) : forgotStep === 1 ? (
          <form onSubmit={handleSendForgotOtp}>
            <div className="form-group">
              <label className="form-label">Username or Registered Gmail</label>
              <div className="input-with-icon">
                <Mail size={18} className="input-icon" />
                <input
                  type="text"
                  className="form-control"
                  placeholder="Enter username or Gmail"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                  autoFocus
                />
              </div>
            </div>

            <button type="submit" className="btn-primary-coral" disabled={loading} style={{ marginTop: '18px' }}>
              <span>{loading ? 'Sending OTP...' : 'Send OTP to Gmail'}</span>
              <ArrowRight size={18} />
            </button>

            <button
              type="button"
              onClick={backToLogin}
              style={{
                width: '100%',
                marginTop: '12px',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid #E2E8F0',
                background: '#F8FAFC',
                color: '#475569',
                fontWeight: 700,
                fontSize: '13.5px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <ArrowLeft size={15} />
              <span>Back to Login</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleResetPassword}>
            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label className="form-label" style={{ marginBottom: 0 }}>
                  Gmail OTP {maskedEmail ? `(${maskedEmail})` : ''}
                </label>
                <button
                  type="button"
                  onClick={() => handleSendForgotOtp()}
                  disabled={loading}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#2563EB',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  <RefreshCw size={12} />
                  <span>Resend OTP</span>
                </button>
              </div>
              <div className="input-with-icon">
                <KeyRound size={18} className="input-icon" />
                <input
                  type="text"
                  className="form-control"
                  placeholder="Enter 6-digit OTP from Gmail"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  maxLength={6}
                  required
                  autoFocus
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">New Password</label>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" />
                <input
                  type={showNewPwd ? 'text' : 'password'}
                  className="form-control"
                  placeholder="Minimum 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="btn-toggle-pwd"
                  onClick={() => setShowNewPwd(!showNewPwd)}
                  title={showNewPwd ? 'Hide password' : 'Show password'}
                >
                  {showNewPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Confirm New Password</label>
              <div className="input-with-icon">
                <Lock size={18} className="input-icon" />
                <input
                  type={showNewPwd ? 'text' : 'password'}
                  className="form-control"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
            </div>

            <button type="submit" className="btn-primary-coral" disabled={loading} style={{ marginTop: '18px' }}>
              <span>{loading ? 'Verifying & Resetting...' : 'Verify OTP & Reset Password'}</span>
              <CheckCircle2 size={18} />
            </button>

            <button
              type="button"
              onClick={backToLogin}
              style={{
                width: '100%',
                marginTop: '12px',
                padding: '10px 14px',
                borderRadius: '10px',
                border: '1px solid #E2E8F0',
                background: '#F8FAFC',
                color: '#475569',
                fontWeight: 700,
                fontSize: '13.5px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px'
              }}
            >
              <ArrowLeft size={15} />
              <span>Back to Login</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

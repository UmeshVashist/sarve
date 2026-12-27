import React, { useState, useEffect } from 'react';
import {
  X, User, Lock, Mail, KeyRound, Eye, EyeOff,
  CheckCircle2, AlertCircle, ShieldCheck, Send, RefreshCw
} from 'lucide-react';
import { API_BASE_URL } from '../config';

export default function ProfileModal({ isOpen, onClose, user, onUpdateUser }) {
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [otpSent, setOtpSent] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otp, setOtp] = useState('');

  const [loadingProfile, setLoadingProfile] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isOpen || !user) return;
    setError('');
    setSuccessMsg('');
    setOtpSent(false);
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setNewUsername(user.username || '');
    setRegisteredEmail(user.email || '');
    setEmailInput(user.email || '');

    // Fetch latest profile from DB so registered Gmail is accurate
    setLoadingProfile(true);
    fetch(
      `${API_BASE_URL}/api/auth/profile?userId=${encodeURIComponent(user.id || '')}&username=${encodeURIComponent(user.username || '')}`
    )
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.user) {
          setNewUsername(data.user.username || user.username || '');
          setRegisteredEmail(data.user.email || '');
          setEmailInput(data.user.email || '');
        }
      })
      .catch(() => {})
      .finally(() => setLoadingProfile(false));
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  const handleSendOtp = async () => {
    setError('');
    setSuccessMsg('');

    const targetEmail = (registeredEmail || emailInput).trim();
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      setError('OTP bhejne ke liye valid Gmail address enter karein.');
      return;
    }

    if (!newUsername.trim() && !newPassword && !emailInput.trim()) {
      setError('Kripya kam se kam Username, Password ya Gmail me change enter karein.');
      return;
    }

    if (newPassword && newPassword.length < 6) {
      setError('New password kam se kam 6 characters ka hona chahiye.');
      return;
    }

    if (newPassword && newPassword !== confirmPassword) {
      setError('New password aur Confirm password match nahi kar rahe.');
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/profile/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          currentUsername: user.username,
          email: emailInput.trim()
        })
      });
      const data = await res.json();
      if (data.success) {
        setOtpSent(true);
        setMaskedEmail(data.maskedEmail || targetEmail);
        setSuccessMsg(data.message || 'OTP aapke Gmail par bhej diya gaya hai.');
      } else {
        setError(data.message || 'OTP send karne me error aaya.');
      }
    } catch (err) {
      setError('Server se connect nahi ho paya. Kripya dubara try karein.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSaveChanges = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!otpSent || !otp.trim()) {
      setError('Gmail OTP verify kiye bina Username ya Password change nahi ho sakta.');
      return;
    }

    if (newPassword && newPassword.length < 6) {
      setError('New password kam se kam 6 characters ka hona chahiye.');
      return;
    }

    if (newPassword && newPassword !== confirmPassword) {
      setError('New password aur Confirm password match nahi kar rahe.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/profile/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          currentUsername: user.username,
          otp: otp.trim(),
          newUsername: newUsername.trim(),
          newPassword: newPassword || '',
          newEmail: emailInput.trim()
        })
      });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg(data.message || 'Profile updated successfully!');
        if (onUpdateUser && data.user) {
          onUpdateUser(data.user);
        }
        setTimeout(() => {
          onClose();
        }, 1100);
      } else {
        setError(data.message || 'Profile update failed.');
      }
    } catch (err) {
      setError('Server error while updating profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
      onClick={onClose}
    >
      <div
        className="animate-slide-up"
        style={{
          width: '100%',
          maxWidth: '470px',
          background: '#FFFFFF',
          borderRadius: '18px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.25)',
          border: '1px solid #E2E8F0',
          overflow: 'hidden'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '18px 22px',
            background: 'linear-gradient(135deg, #0F172A 0%, #1E293B 100%)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '12px',
                background: 'rgba(255,255,255,0.14)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <ShieldCheck size={22} color="#34D399" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '17px', fontWeight: 800 }}>Account Profile & Security</h3>
              <p style={{ margin: 0, fontSize: '12px', color: '#CBD5E1' }}>
                Gmail OTP verification required for changes
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.12)',
              border: 'none',
              borderRadius: '8px',
              width: '32px',
              height: '32px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FFFFFF',
              cursor: 'pointer'
            }}
            title="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSaveChanges} style={{ padding: '20px 22px', maxHeight: '80vh', overflowY: 'auto' }}>
          {loadingProfile && (
            <div style={{ fontSize: '12.5px', color: '#64748B', marginBottom: '12px' }}>
              Loading profile details...
            </div>
          )}

          {error && (
            <div className="error-banner animate-fade-in" style={{ marginBottom: '14px' }}>
              <AlertCircle size={17} />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div
              className="animate-fade-in"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '10px 12px',
                borderRadius: '10px',
                background: '#ECFDF5',
                border: '1px solid #A7F3D0',
                color: '#065F46',
                fontSize: '13px',
                fontWeight: 600,
                marginBottom: '14px'
              }}
            >
              <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Gmail Field */}
          <div className="form-group" style={{ marginBottom: '14px' }}>
            <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Gmail Address (for OTP)</span>
              {registeredEmail && (
                <span style={{ fontSize: '11px', color: '#16A34A', fontWeight: 700 }}>Registered</span>
              )}
            </label>
            <div className="input-with-icon">
              <Mail size={17} className="input-icon" />
              <input
                type="email"
                className="form-control"
                placeholder="yourname@gmail.com"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                required
              />
            </div>
            {registeredEmail && emailInput.trim() !== registeredEmail && (
              <p style={{ margin: '4px 0 0', fontSize: '11.5px', color: '#D97706' }}>
                Security: OTP aapke existing registered Gmail ({registeredEmail}) par bheja jayega.
              </p>
            )}
          </div>

          {/* Username Field */}
          <div className="form-group" style={{ marginBottom: '14px' }}>
            <label className="form-label">Username</label>
            <div className="input-with-icon">
              <User size={17} className="input-icon" />
              <input
                type="text"
                className="form-control"
                placeholder="Enter username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                required
              />
            </div>
          </div>

          {/* New Password Field */}
          <div className="form-group" style={{ marginBottom: '14px' }}>
            <label className="form-label">New Password (optional if only changing username)</label>
            <div className="input-with-icon">
              <Lock size={17} className="input-icon" />
              <input
                type={showPassword ? 'text' : 'password'}
                className="form-control"
                placeholder="Minimum 6 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <button
                type="button"
                className="btn-toggle-pwd"
                onClick={() => setShowPassword(!showPassword)}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {/* Confirm Password Field */}
          {newPassword && (
            <div className="form-group" style={{ marginBottom: '14px' }}>
              <label className="form-label">Confirm New Password</label>
              <div className="input-with-icon">
                <Lock size={17} className="input-icon" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="form-control"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* OTP Verification Box */}
          <div
            style={{
              padding: '14px',
              borderRadius: '12px',
              background: '#F8FAFC',
              border: '1px solid #CBD5E1',
              marginBottom: '16px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: otpSent ? '10px' : '0' }}>
              <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#334155' }}>
                {otpSent ? `Enter 6-Digit OTP (${maskedEmail})` : 'Gmail OTP Verification Required'}
              </div>
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={sendingOtp}
                style={{
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #2563EB, #1D4ED8)',
                  color: '#FFFFFF',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: sendingOtp ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                {otpSent ? <RefreshCw size={13} /> : <Send size={13} />}
                <span>{sendingOtp ? 'Sending...' : otpSent ? 'Resend OTP' : 'Send OTP'}</span>
              </button>
            </div>

            {otpSent && (
              <div className="input-with-icon">
                <KeyRound size={17} className="input-icon" />
                <input
                  type="text"
                  className="form-control"
                  placeholder="Enter 6-digit OTP from Gmail"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  maxLength={6}
                  autoFocus
                />
              </div>
            )}
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '10px 16px',
                borderRadius: '10px',
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#475569',
                fontWeight: 700,
                fontSize: '13.5px',
                cursor: 'pointer'
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!otpSent || !otp.trim() || saving}
              style={{
                padding: '10px 18px',
                borderRadius: '10px',
                border: 'none',
                background: !otpSent || !otp.trim() ? '#94A3B8' : 'linear-gradient(135deg, #059669, #10B981)',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: '13.5px',
                cursor: !otpSent || !otp.trim() || saving ? 'not-allowed' : 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <CheckCircle2 size={16} />
              <span>{saving ? 'Updating...' : 'Verify OTP & Save'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

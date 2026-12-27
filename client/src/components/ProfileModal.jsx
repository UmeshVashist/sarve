import React, { useState, useEffect } from 'react';
import {
  X, User, Lock, Mail, KeyRound, Eye, EyeOff,
  CheckCircle2, AlertCircle, ShieldCheck, Send, RefreshCw, ArrowRight
} from 'lucide-react';
import { API_BASE_URL } from '../config';

export default function ProfileModal({ isOpen, onClose, user, onUpdateUser }) {
  const [activeTab, setActiveTab] = useState('credentials'); // 'credentials' | 'change_email'

  const [registeredEmail, setRegisteredEmail] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [otpSent, setOtpSent] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [otp, setOtp] = useState('');

  // Change Registered Gmail (2-Step Old OTP -> New OTP) state
  const [emailStep, setEmailStep] = useState(1); // 1: send old OTP, 2: enter old OTP + new email, 3: enter new OTP
  const [oldOtp, setOldOtp] = useState('');
  const [newGmail, setNewGmail] = useState('');
  const [newOtp, setNewOtp] = useState('');
  const [maskedOldEmail, setMaskedOldEmail] = useState('');
  const [maskedNewEmail, setMaskedNewEmail] = useState('');

  const [loadingProfile, setLoadingProfile] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!isOpen || !user) return;
    setActiveTab('credentials');
    setError('');
    setSuccessMsg('');
    setOtpSent(false);
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setNewUsername(user.username || '');
    setRegisteredEmail(user.email || '');
    setEmailInput(user.email || '');

    setEmailStep(1);
    setOldOtp('');
    setNewGmail('');
    setNewOtp('');
    setMaskedOldEmail('');
    setMaskedNewEmail('');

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

  const switchTab = (tab) => {
    setActiveTab(tab);
    setError('');
    setSuccessMsg('');
  };

  // --- Tab 1: Username & Password ---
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
          newEmail: registeredEmail ? registeredEmail : emailInput.trim()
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

  // --- Tab 2: Change Registered Gmail (Old OTP -> New OTP) ---
  const handleSendOldEmailOtp = async () => {
    setError('');
    setSuccessMsg('');
    setSendingOtp(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/profile/change-email/send-old-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          currentUsername: user.username
        })
      });
      const data = await res.json();
      if (data.success) {
        setMaskedOldEmail(data.maskedOldEmail || registeredEmail);
        setEmailStep(2);
        setSuccessMsg(data.message || 'Purane Gmail par OTP bhej diya gaya hai.');
      } else {
        setError(data.message || 'Old Gmail par OTP bhejne me error aaya.');
      }
    } catch (err) {
      setError('Server connection failed.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyOldAndSendNewOtp = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!oldOtp.trim()) {
      setError('Kripya purane Gmail ka OTP enter karein.');
      return;
    }
    if (!newGmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newGmail.trim())) {
      setError('Kripya valid New Gmail address enter karein.');
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/profile/change-email/verify-old-and-send-new-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          currentUsername: user.username,
          oldOtp: oldOtp.trim(),
          newEmail: newGmail.trim()
        })
      });
      const data = await res.json();
      if (data.success) {
        setMaskedNewEmail(data.maskedNewEmail || newGmail.trim());
        setEmailStep(3);
        setSuccessMsg(data.message || 'New Gmail par OTP bhej diya gaya hai.');
      } else {
        setError(data.message || 'Verification failed.');
      }
    } catch (err) {
      setError('Server connection failed.');
    } finally {
      setSendingOtp(false);
    }
  };

  const handleConfirmNewEmail = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!newOtp.trim()) {
      setError('Kripya naye Gmail par aaya OTP enter karein.');
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/auth/profile/change-email/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          currentUsername: user.username,
          newEmail: newGmail.trim(),
          newOtp: newOtp.trim()
        })
      });
      const data = await res.json();
      if (data.success) {
        setSuccessMsg(data.message || 'Registered Gmail successfully change ho gaya!');
        setRegisteredEmail(data.user?.email || newGmail.trim());
        setEmailInput(data.user?.email || newGmail.trim());
        if (onUpdateUser && data.user) {
          onUpdateUser(data.user);
        }
        setTimeout(() => {
          setEmailStep(1);
          setOldOtp('');
          setNewOtp('');
          setNewGmail('');
          setActiveTab('credentials');
        }, 1200);
      } else {
        setError(data.message || 'New Gmail OTP verification failed.');
      }
    } catch (err) {
      setError('Server connection failed.');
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
          maxWidth: '485px',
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
                Gmail OTP verification required for all changes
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

        {/* Tabs */}
        {registeredEmail && (
          <div
            style={{
              display: 'flex',
              background: '#F8FAFC',
              borderBottom: '1px solid #E2E8F0',
              padding: '6px 22px 0',
              gap: '8px'
            }}
          >
            <button
              type="button"
              onClick={() => switchTab('credentials')}
              style={{
                padding: '9px 14px',
                border: 'none',
                borderBottom: activeTab === 'credentials' ? '2.5px solid #2563EB' : '2.5px solid transparent',
                background: 'transparent',
                color: activeTab === 'credentials' ? '#1D4ED8' : '#64748B',
                fontWeight: 700,
                fontSize: '13px',
                cursor: 'pointer'
              }}
            >
              Username & Password
            </button>
            <button
              type="button"
              onClick={() => switchTab('change_email')}
              style={{
                padding: '9px 14px',
                border: 'none',
                borderBottom: activeTab === 'change_email' ? '2.5px solid #2563EB' : '2.5px solid transparent',
                background: 'transparent',
                color: activeTab === 'change_email' ? '#1D4ED8' : '#64748B',
                fontWeight: 700,
                fontSize: '13px',
                cursor: 'pointer'
              }}
            >
              Change Registered Gmail
            </button>
          </div>
        )}

        {/* Body */}
        <div style={{ padding: '20px 22px', maxHeight: '78vh', overflowY: 'auto' }}>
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

          {activeTab === 'credentials' ? (
            <form onSubmit={handleSaveChanges}>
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
                    value={registeredEmail || emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    readOnly={Boolean(registeredEmail)}
                    style={registeredEmail ? { background: '#F1F5F9', color: '#475569', cursor: 'not-allowed' } : {}}
                    required
                  />
                </div>
                {registeredEmail && (
                  <p style={{ margin: '4px 0 0', fontSize: '11.5px', color: '#64748B' }}>
                    Gmail change karne ke liye upar <strong>"Change Registered Gmail"</strong> tab use karein (Old + New Gmail OTP zaroori hai).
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
          ) : (
            <div>
              {/* Step Indicator */}
              <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', fontSize: '12px', fontWeight: 700 }}>
                <span style={{
                  flex: 1, textAlign: 'center', padding: '6px 8px', borderRadius: '8px',
                  background: emailStep >= 1 ? '#DBEAFE' : '#F1F5F9', color: emailStep >= 1 ? '#1D4ED8' : '#64748B'
                }}>
                  1. Old Gmail OTP
                </span>
                <span style={{
                  flex: 1, textAlign: 'center', padding: '6px 8px', borderRadius: '8px',
                  background: emailStep >= 3 ? '#DBEAFE' : '#F1F5F9', color: emailStep >= 3 ? '#1D4ED8' : '#64748B'
                }}>
                  2. New Gmail OTP
                </span>
              </div>

              {emailStep === 1 && (
                <div>
                  <div className="form-group" style={{ marginBottom: '14px' }}>
                    <label className="form-label">Current Registered Gmail</label>
                    <div className="input-with-icon">
                      <Mail size={17} className="input-icon" />
                      <input
                        type="email"
                        className="form-control"
                        value={registeredEmail}
                        readOnly
                        style={{ background: '#F1F5F9', color: '#475569' }}
                      />
                    </div>
                  </div>
                  <p style={{ fontSize: '12.5px', color: '#475569', marginBottom: '16px' }}>
                    Registered Gmail change karne ke liye pehle aapke <strong>purane Gmail</strong> par OTP jayega, phir <strong>naye Gmail</strong> par OTP jayega.
                  </p>
                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={onClose}
                      style={{
                        padding: '10px 16px', borderRadius: '10px', border: '1px solid #CBD5E1',
                        background: '#FFFFFF', color: '#475569', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer'
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSendOldEmailOtp}
                      disabled={sendingOtp}
                      style={{
                        padding: '10px 18px', borderRadius: '10px', border: 'none',
                        background: 'linear-gradient(135deg, #2563EB, #1D4ED8)', color: '#FFFFFF',
                        fontWeight: 700, fontSize: '13.5px', cursor: sendingOtp ? 'not-allowed' : 'pointer',
                        display: 'inline-flex', alignItems: 'center', gap: '6px'
                      }}
                    >
                      <Send size={15} />
                      <span>{sendingOtp ? 'Sending...' : 'Send OTP to Old Gmail'}</span>
                    </button>
                  </div>
                </div>
              )}

              {emailStep === 2 && (
                <form onSubmit={handleVerifyOldAndSendNewOtp}>
                  <div className="form-group" style={{ marginBottom: '14px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <label className="form-label" style={{ marginBottom: 0 }}>
                        Old Gmail OTP ({maskedOldEmail})
                      </label>
                      <button
                        type="button"
                        onClick={handleSendOldEmailOtp}
                        disabled={sendingOtp}
                        style={{
                          background: 'none', border: 'none', padding: 0, fontSize: '12px',
                          fontWeight: 700, color: '#2563EB', cursor: 'pointer'
                        }}
                      >
                        Resend Old OTP
                      </button>
                    </div>
                    <div className="input-with-icon">
                      <KeyRound size={17} className="input-icon" />
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Enter 6-digit OTP from Old Gmail"
                        value={oldOtp}
                        onChange={(e) => setOldOtp(e.target.value)}
                        maxLength={6}
                        required
                        autoFocus
                      />
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: '16px' }}>
                    <label className="form-label">New Gmail Address</label>
                    <div className="input-with-icon">
                      <Mail size={17} className="input-icon" />
                      <input
                        type="email"
                        className="form-control"
                        placeholder="Enter new Gmail address"
                        value={newGmail}
                        onChange={(e) => setNewGmail(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={() => setEmailStep(1)}
                      style={{
                        padding: '10px 16px', borderRadius: '10px', border: '1px solid #CBD5E1',
                        background: '#FFFFFF', color: '#475569', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer'
                      }}
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={sendingOtp}
                      style={{
                        padding: '10px 18px', borderRadius: '10px', border: 'none',
                        background: 'linear-gradient(135deg, #2563EB, #1D4ED8)', color: '#FFFFFF',
                        fontWeight: 700, fontSize: '13.5px', cursor: sendingOtp ? 'not-allowed' : 'pointer',
                        display: 'inline-flex', alignItems: 'center', gap: '6px'
                      }}
                    >
                      <span>{sendingOtp ? 'Verifying...' : 'Verify Old & Send New OTP'}</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </form>
              )}

              {emailStep === 3 && (
                <form onSubmit={handleConfirmNewEmail}>
                  <div className="form-group" style={{ marginBottom: '16px' }}>
                    <label className="form-label">
                      New Gmail OTP ({maskedNewEmail})
                    </label>
                    <div className="input-with-icon">
                      <KeyRound size={17} className="input-icon" />
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Enter 6-digit OTP from New Gmail"
                        value={newOtp}
                        onChange={(e) => setNewOtp(e.target.value)}
                        maxLength={6}
                        required
                        autoFocus
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={() => setEmailStep(2)}
                      style={{
                        padding: '10px 16px', borderRadius: '10px', border: '1px solid #CBD5E1',
                        background: '#FFFFFF', color: '#475569', fontWeight: 700, fontSize: '13.5px', cursor: 'pointer'
                      }}
                    >
                      Back
                    </button>
                    <button
                      type="submit"
                      disabled={saving || !newOtp.trim()}
                      style={{
                        padding: '10px 18px', borderRadius: '10px', border: 'none',
                        background: !newOtp.trim() ? '#94A3B8' : 'linear-gradient(135deg, #059669, #10B981)',
                        color: '#FFFFFF', fontWeight: 700, fontSize: '13.5px',
                        cursor: saving || !newOtp.trim() ? 'not-allowed' : 'pointer',
                        display: 'inline-flex', alignItems: 'center', gap: '6px'
                      }}
                    >
                      <CheckCircle2 size={16} />
                      <span>{saving ? 'Updating...' : 'Verify New OTP & Update Gmail'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

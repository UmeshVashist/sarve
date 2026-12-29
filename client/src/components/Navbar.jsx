import React from 'react';
import { LogOut, User, ShieldCheck, Scale, Users, LayoutDashboard, Globe, Compass, Briefcase, FolderArchive, Key, MessageSquare, TrendingUp, Code2, Clock } from 'lucide-react';

const NAV_MODULES = [
  { id: 'prisoner', short: 'PS', full: 'Prisoner Survey', bg: '#EFF6FF', color: '#1D4ED8', border: '#BFDBFE' },
  { id: 'new_prisoner', short: 'NP', full: 'New Prisoner', bg: '#EEF2FF', color: '#4338CA', border: '#C7D2FE' },
  { id: 'advocate', short: 'AS', full: 'Advocate Survey', bg: '#FFF7ED', color: '#C2410C', border: '#FED7AA' },
  { id: 'web_review', short: 'WR', full: 'Web Review', bg: '#F0FDF4', color: '#15803D', border: '#BBF7D0' },
  { id: 'raasta', short: 'RF', full: 'Raasta Function', bg: '#FAF5FF', color: '#7E22CE', border: '#E9D5FF' },
  { id: 'work_role', short: 'WR', full: 'Work Role', bg: '#FEF3C7', color: '#B45309', border: '#FDE68A' },
  { id: 'doc_store', short: 'DS', full: 'Doc Store', bg: '#CCFBF1', color: '#0D9488', border: '#99F6E4' },
  { id: 'pass_ms', short: 'PM', full: 'Pass MS', bg: '#EDE9FE', color: '#7C3AED', border: '#DDD6FE' },
  { id: 'one_to_one', short: '1 to 1', full: '1 to 1', bg: '#DCFCE7', color: '#15803D', border: '#86EFAC' },
  { id: 'ops', short: 'OT', full: 'OPS Task', bg: '#DBEAFE', color: '#1D4ED8', border: '#BFDBFE' },
  { id: 'investment', short: 'INV', full: 'Investment', bg: '#DCFCE7', color: '#15803D', border: '#86EFAC' },
  { id: 'api', short: 'API', full: 'API', bg: '#E0F2FE', color: '#0369A1', border: '#BAE6FD' }
];

function formatCountdown(totalSec) {
  const sec = Math.max(0, Number(totalSec) || 0);
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function Navbar({ user, currentScreen = 'dashboard', onLogout, onHomeClick, onNavigateModule, onProfileClick, fastAutoLogout = true, remainingSeconds = 600, onToggleAutoLogout }) {
  const getModuleConfig = () => {
    switch (currentScreen) {
      case 'prisoner':
        return {
          title: 'Prisoner Survey Module',
          badgeText: 'Prisoner Survey',
          subtitle: 'UT / CT Prisoner Field Records Management',
          bg: '#EFF6FF',
          color: '#1D4ED8',
          border: '#BFDBFE',
          icon: Users
        };
      case 'new_prisoner':
        return {
          title: 'New Prisoner Module',
          badgeText: 'New Prisoner',
          subtitle: 'UT / CT New Prisoner Field Records Management',
          bg: '#EEF2FF',
          color: '#4338CA',
          border: '#C7D2FE',
          icon: Users
        };
      case 'advocate':
        return {
          title: 'Advocate Survey Module',
          badgeText: 'Advocate Survey',
          subtitle: 'Advocate & Legal Practitioner Survey System',
          bg: '#FFF7ED',
          color: '#C2410C',
          border: '#FED7AA',
          icon: Scale
        };
      case 'web_review':
        return {
          title: 'Web Review Module',
          badgeText: 'Web Review',
          subtitle: 'Website URL & Performance Reviews Directory',
          bg: '#F0FDF4',
          color: '#15803D',
          border: '#BBF7D0',
          icon: Globe
        };
      case 'raasta':
        return {
          title: 'Raasta Function Module',
          badgeText: 'Raasta Function',
          subtitle: 'Portal Operations, Functions & Execution Details',
          bg: '#FAF5FF',
          color: '#7E22CE',
          border: '#E9D5FF',
          icon: Compass
        };
      case 'work_role':
        return {
          title: 'Work Role Module',
          badgeText: 'Work Role',
          subtitle: 'Organizational Roles & Work Task Allocation',
          bg: '#FEF3C7',
          color: '#B45309',
          border: '#FDE68A',
          icon: Briefcase
        };
      case 'doc_store':
        return {
          title: 'Doc Store Module',
          badgeText: 'Doc Store',
          subtitle: 'Cloudflare R2 Object Storage & Directory Manager',
          bg: '#CCFBF1',
          color: '#0D9488',
          border: '#99F6E4',
          icon: FolderArchive
        };
      case 'pass_ms':
        return {
          title: 'Pass MS Module',
          badgeText: 'Pass MS',
          subtitle: 'Credentials Vault & Secure Password Management',
          bg: '#EDE9FE',
          color: '#7C3AED',
          border: '#DDD6FE',
          icon: Key
        };
      case 'one_to_one':
        return {
          title: '1 to 1 Chat Module',
          badgeText: '1 to 1',
          subtitle: 'Real-Time WhatsApp Style Group Chat System',
          bg: '#DCFCE7',
          color: '#15803D',
          border: '#86EFAC',
          icon: MessageSquare
        };
      case 'ops':
        return {
          title: 'OPS Task Module',
          badgeText: 'OPS Task',
          subtitle: 'Operations & Work Tracking Manager',
          bg: '#DBEAFE',
          color: '#1D4ED8',
          border: '#BFDBFE',
          icon: Briefcase
        };
      case 'investment':
        return {
          title: 'Investment Module',
          badgeText: 'Investment',
          subtitle: 'Investment Records, Amounts & Role Allocation',
          bg: '#DCFCE7',
          color: '#15803D',
          border: '#86EFAC',
          icon: TrendingUp
        };
      case 'api':
        return {
          title: 'API Module',
          badgeText: 'API',
          subtitle: 'API Endpoints, URLs & Keys Manager',
          bg: '#E0F2FE',
          color: '#0369A1',
          border: '#BAE6FD',
          icon: Code2
        };
      default:
        return {
          title: 'Main Dashboard',
          badgeText: 'Dashboard',
          subtitle: 'Legal Survey, Web Review & Operations System',
          bg: '#F8FAFC',
          color: '#475569',
          border: '#E2E8F0',
          icon: LayoutDashboard
        };
    }
  };

  const currentMod = getModuleConfig();
  const IconComponent = currentMod.icon;
  const otherModules = currentScreen !== 'dashboard'
    ? NAV_MODULES.filter((m) => m.id !== currentScreen)
    : [];

  return (
    <header className="app-header" style={{ gap: '12px' }}>
      <div className="header-brand" onClick={onHomeClick} title="Go to Dashboard">
        <span className="brand-badge">SURVEY</span>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {/* Active Module Pill */}
            <span
              className="nav-module-pill"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '3px 12px',
                borderRadius: '20px',
                fontSize: '12px',
                fontWeight: 800,
                background: currentMod.bg,
                color: currentMod.color,
                border: `1.5px solid ${currentMod.border}`,
                boxShadow: '0 1px 3px rgba(0,0,0,0.06)'
              }}
            >
              <IconComponent size={14} />
              <span className="module-title-full">{currentMod.title}</span>
              <span className="module-title-short">{currentMod.badgeText}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Quick Module Switcher (Only visible when inside a module, excludes active module) */}
      {otherModules.length > 0 && onNavigateModule && (
        <nav
          aria-label="Quick Switch Modules"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            flexWrap: 'wrap',
            justifyContent: 'center',
            flex: '1 1 auto',
            minWidth: 0
          }}
        >
          {otherModules.map((mod) => (
            <button
              key={mod.id}
              type="button"
              onClick={() => onNavigateModule(mod.id)}
              title={mod.full}
              style={{
                padding: '5px 10px',
                borderRadius: '8px',
                fontSize: '12px',
                fontWeight: 800,
                background: mod.bg,
                color: mod.color,
                border: `1.5px solid ${mod.border}`,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                boxShadow: '0 1px 2px rgba(15, 23, 42, 0.05)'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-1px)';
                e.currentTarget.style.boxShadow = '0 4px 10px rgba(15, 23, 42, 0.12)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = '0 1px 2px rgba(15, 23, 42, 0.05)';
              }}
            >
              {mod.short}
            </button>
          ))}
        </nav>
      )}

      <div className="header-actions">
        {onToggleAutoLogout && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>
            <button
              type="button"
              onClick={onToggleAutoLogout}
              title={fastAutoLogout ? 'Auto Logout ON: 10 minutes inactivity (Click for 1 hour)' : 'Auto Logout OFF: 1 hour inactivity (Click for 10 minutes)'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '5px 11px',
                borderRadius: '999px',
                border: `1.5px solid ${fastAutoLogout ? '#86EFAC' : '#CBD5E1'}`,
                background: fastAutoLogout ? '#F0FDF4' : '#F8FAFC',
                color: fastAutoLogout ? '#15803D' : '#475569',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                whiteSpace: 'nowrap'
              }}
            >
              <Clock size={14} />
              <span>{fastAutoLogout ? '10m' : '1h'}</span>
              <span
                style={{
                  width: '30px',
                  height: '16px',
                  borderRadius: '999px',
                  background: fastAutoLogout ? '#16A34A' : '#94A3B8',
                  position: 'relative',
                  display: 'inline-block',
                  transition: 'background 0.15s ease'
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    top: '2px',
                    left: fastAutoLogout ? '16px' : '2px',
                    width: '12px',
                    height: '12px',
                    borderRadius: '50%',
                    background: '#FFFFFF',
                    transition: 'left 0.15s ease'
                  }}
                />
              </span>
            </button>
            <span
              style={{
                fontSize: '10.5px',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                color: fastAutoLogout ? '#15803D' : '#475569',
                lineHeight: 1.1,
                whiteSpace: 'nowrap'
              }}
            >
              {formatCountdown(remainingSeconds)} left
            </span>
          </div>
        )}

        {user && (
          <button
            type="button"
            className="user-badge"
            onClick={onProfileClick}
            title="Profile & Security Settings (Change Username / Password)"
            style={{ cursor: 'pointer', border: '1px solid #E2E8F0', background: '#FFFFFF' }}
          >
            <span className="user-avatar">
              <User size={14} />
            </span>
            <span className="user-name-text">{user.username}</span>
            <span className="user-active-tag" style={{ fontSize: '11px', color: '#16A34A', display: 'flex', alignItems: 'center', gap: '3px' }}>
              <ShieldCheck size={13} /> Active
            </span>
          </button>
        )}

        <button className="btn-logout" onClick={onLogout} title="Sign Out">
          <LogOut size={15} />
          <span>Logout</span>
        </button>
      </div>
    </header>
  );
}

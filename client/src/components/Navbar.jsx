import React from 'react';
import { LogOut, User, ShieldCheck, Scale, Users, LayoutDashboard, Globe, Compass, Briefcase, FolderArchive, Key, MessageSquare } from 'lucide-react';

export default function Navbar({ user, currentScreen = 'dashboard', onLogout, onHomeClick }) {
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

  return (
    <header className="app-header">
      <div className="header-brand" onClick={onHomeClick} title="Go to Dashboard">
        <span className="brand-badge">SURVEY</span>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <span className="brand-title">Legal Survey Portal</span>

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
          <div className="brand-subtitle">{currentMod.subtitle}</div>
        </div>
      </div>

      <div className="header-actions">
        {user && (
          <div className="user-badge">
            <span className="user-avatar">
              <User size={14} />
            </span>
            <span className="user-name-text">{user.username}</span>
            <span className="user-active-tag" style={{ fontSize: '11px', color: '#16A34A', display: 'flex', alignItems: 'center', gap: '3px' }}>
              <ShieldCheck size={13} /> Active
            </span>
          </div>
        )}

        <button className="btn-logout" onClick={onLogout} title="Sign Out">
          <LogOut size={15} />
          <span>Logout</span>
        </button>
      </div>
    </header>
  );
}

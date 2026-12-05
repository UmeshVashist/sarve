import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import * as XLSX from 'xlsx';
import {
  ClipboardList, Plus, Search, RefreshCw, ArrowLeft, Download,
  Trash2, Edit3, X, CheckCircle2, Clock, AlertCircle, Save
} from 'lucide-react';
import { API_BASE_URL } from '../config';

export default function OpsHome({ onBackToDashboard }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'done'
  const [statusBanner, setStatusBanner] = useState(null);

  // Add / Edit Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [formData, setFormData] = useState({ title: '', work: '' });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const titleInputRef = useRef(null);

  const showBanner = (type, message) => {
    setStatusBanner({ type, message });
    setTimeout(() => setStatusBanner(null), 4000);
  };

  // Fetch all OPS tasks from database
  const fetchTasks = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/ops/list?_t=${Date.now()}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) {
        setTasks(data.data);
      } else {
        setTasks([]);
      }
    } catch (err) {
      console.error('Failed to fetch OPS tasks:', err);
      showBanner('error', 'Failed to load OPS data: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTasks();
  }, []);

  // Escape key closes modal
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && isModalOpen && !saving) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isModalOpen, saving]);

  // Stats
  const stats = useMemo(() => {
    const total = tasks.length;
    const done = tasks.filter((t) => Boolean(t.is_done)).length;
    const pending = total - done;
    return { total, pending, done };
  }, [tasks]);

  // Filtered tasks by Title search & Status dropdown (All / Pending / Done)
  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      const isDone = Boolean(t.is_done);
      if (statusFilter === 'pending' && isDone) return false;
      if (statusFilter === 'done' && !isDone) return false;
      if (q && !(t.title || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tasks, searchQuery, statusFilter]);

  // Open Add Modal
  const handleOpenAdd = () => {
    setEditingTask(null);
    setFormData({ title: '', work: '' });
    setFormError('');
    setIsModalOpen(true);
    setTimeout(() => titleInputRef.current?.focus(), 60);
  };

  // Open Edit Modal
  const handleOpenEdit = (task) => {
    setEditingTask(task);
    setFormData({ title: task.title || '', work: task.work || '' });
    setFormError('');
    setIsModalOpen(true);
    setTimeout(() => titleInputRef.current?.focus(), 60);
  };

  // Save Add / Edit to database
  const handleSaveForm = async (e) => {
    e.preventDefault();
    const cleanTitle = formData.title.trim();
    const cleanWork = formData.work.trim();
    if (!cleanTitle || !cleanWork) {
      setFormError('Title aur Work dono required hain!');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const isEdit = Boolean(editingTask);
      const url = isEdit
        ? `${API_BASE_URL}/api/ops/tasks/${editingTask.id}`
        : `${API_BASE_URL}/api/ops/tasks`;
      const method = isEdit ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: cleanTitle, work: cleanWork })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to save OPS task');
      }

      setIsModalOpen(false);
      showBanner('success', isEdit ? 'OPS data updated successfully!' : 'OPS data added successfully!');
      fetchTasks();
    } catch (err) {
      setFormError(err.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  // Toggle Checkbox (Checked = Done, Unchecked = Pending)
  const handleToggleDone = async (task) => {
    const nextDone = task.is_done ? 0 : 1;
    // Optimistic update
    setTasks((prev) =>
      prev.map((item) => (item.id === task.id ? { ...item, is_done: nextDone } : item))
    );

    try {
      const res = await fetch(`${API_BASE_URL}/api/ops/tasks/${task.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_done: nextDone })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Failed to update status');
      }
    } catch (err) {
      // Revert on failure
      setTasks((prev) =>
        prev.map((item) => (item.id === task.id ? { ...item, is_done: task.is_done } : item))
      );
      showBanner('error', 'Status update failed: ' + err.message);
    }
  };

  // Delete OPS Task
  const handleDelete = async (task) => {
    if (!window.confirm(`Are you sure you want to delete "${task.title}"?`)) return;
    try {
      const res = await fetch(`${API_BASE_URL}/api/ops/tasks/${task.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Delete failed');
      }
      setTasks((prev) => prev.filter((item) => item.id !== task.id));
      showBanner('success', `"${task.title}" deleted successfully!`);
    } catch (err) {
      showBanner('error', 'Delete failed: ' + err.message);
    }
  };

  // Download Excel (.xlsx) with columns: Title, Work, Status (Done / Pending)
  const handleDownloadExcel = () => {
    const rowsToExport = filteredTasks.map((t) => ({
      Title: t.title || '',
      Work: t.work || '',
      Status: t.is_done ? 'Done' : 'Pending'
    }));

    if (rowsToExport.length === 0) {
      alert('No OPS data available to export!');
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(rowsToExport);
    worksheet['!cols'] = [{ wch: 30 }, { wch: 50 }, { wch: 15 }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'OPS Data');

    const dateStr = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(workbook, `OPS_Report_${dateStr}.xlsx`);
  };

  return (
    <div className="survey-page-container animate-fade-in">
      {/* 1. Top Navigation Bar */}
      <div className="page-top-nav">
        <button className="btn-back-nav" onClick={onBackToDashboard}>
          <ArrowLeft size={16} />
          <span>Back to Dashboard</span>
        </button>

        <button
          className="btn-back-nav"
          onClick={fetchTasks}
          disabled={loading}
          title="Refresh OPS data"
        >
          <RefreshCw size={15} className={loading ? 'spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* 2. Stats Summary Cards */}
      <div className="stats-banner">
        <div className="stat-card">
          <div className="stat-icon blue">
            <ClipboardList size={22} />
          </div>
          <div>
            <div className="stat-value">{stats.total}</div>
            <div className="stat-label">Total OPS Tasks</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon orange">
            <Clock size={22} />
          </div>
          <div>
            <div className="stat-value" style={{ color: '#D97706' }}>{stats.pending}</div>
            <div className="stat-label">Pending Work</div>
          </div>
        </div>

        <div className="stat-card">
          <div className="stat-icon blue" style={{ background: '#DCFCE7', color: '#16A34A' }}>
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div className="stat-value" style={{ color: '#059669' }}>{stats.done}</div>
            <div className="stat-label">Done / Completed</div>
          </div>
        </div>
      </div>

      {/* Notification Banner */}
      {statusBanner && (
        <div className={`doc-status-banner ${statusBanner.type === 'error' ? 'error' : 'success'} animate-fade-in`}>
          {statusBanner.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          <span>{statusBanner.message}</span>
          <button className="banner-close-btn" onClick={() => setStatusBanner(null)}>
            <X size={15} />
          </button>
        </div>
      )}

      {/* 3. Action Bar: Add Data, Excel Download, Status Dropdown, Title Search */}
      <div className="survey-action-bar">
        <div className="action-buttons-group">
          <button className="btn-add-data" onClick={handleOpenAdd}>
            <Plus size={18} />
            <span>Add Data</span>
          </button>

          <button className="btn-download-excel" onClick={handleDownloadExcel}>
            <Download size={17} />
            <span>Download Excel</span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', flex: '1 1 360px', justifyContent: 'flex-end' }}>
          {/* Status Filter Dropdown (All, Pending, Done) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <label htmlFor="ops-status-filter" style={{ fontSize: '12.5px', fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}>
              Status:
            </label>
            <select
              id="ops-status-filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{
                height: '40px',
                padding: '0 12px',
                borderRadius: '10px',
                border: '1.5px solid #E2E8F0',
                backgroundColor: '#F8FAFC',
                color: '#0F172A',
                fontSize: '13.5px',
                fontWeight: 600,
                cursor: 'pointer',
                outline: 'none'
              }}
            >
              <option value="all">All</option>
              <option value="pending">Pending</option>
              <option value="done">Done</option>
            </select>
          </div>

          {/* Search by Title */}
          <div className="search-container" style={{ margin: 0, minWidth: '220px', flex: '1 1 240px' }}>
            <Search size={18} className="search-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Search by Title..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                title="Clear search"
                onClick={() => setSearchQuery('')}
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4. OPS Data Table */}
      <div style={{ background: '#FFFFFF', borderRadius: '18px', border: '1px solid #E2E8F0', boxShadow: '0 4px 14px rgba(0,0,0,0.06)', overflow: 'hidden', marginTop: '16px' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px 24px', color: '#64748B' }}>
            <RefreshCw size={28} className="spin" style={{ margin: '0 auto 10px', display: 'block' }} />
            <div style={{ fontWeight: 600, fontSize: '14px' }}>Loading OPS Data...</div>
          </div>
        ) : filteredTasks.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '48px 24px', color: '#64748B' }}>
            <ClipboardList size={42} color="#CBD5E1" style={{ margin: '0 auto 12px', display: 'block' }} />
            <div style={{ fontWeight: 700, fontSize: '16px', color: '#334155', marginBottom: '6px' }}>
              No OPS tasks found
            </div>
            <div style={{ fontSize: '13.5px', color: '#64748B' }}>
              {searchQuery
                ? `No OPS entry matches title "${searchQuery}".`
                : statusFilter !== 'all'
                  ? `No ${statusFilter} tasks found.`
                  : 'Click "+ Add Data" above to add your first Title & Work entry.'}
            </div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto', overflowY: 'auto', maxHeight: '460px', background: '#FFFFFF' }}>
            <table className="survey-table" style={{ width: '100%', borderCollapse: 'collapse', background: '#FFFFFF' }}>
              <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: '#F8FAFC', boxShadow: '0 1px 0 #E2E8F0' }}>
                <tr style={{ background: '#F8FAFC', borderBottom: '1.5px solid #E2E8F0' }}>
                  <th style={{ width: '50px', textAlign: 'center' }}>Done</th>
                  <th style={{ width: '48px' }}>#</th>
                  <th>Title</th>
                  <th>Work</th>
                  <th style={{ width: '115px', textAlign: 'center' }}>Status</th>
                  <th style={{ width: '120px', textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.map((task, idx) => {
                  const isDone = Boolean(task.is_done);
                  return (
                    <tr
                      key={task.id}
                      style={{
                        background: isDone ? '#F0FDF4' : '#FFFFFF',
                        borderBottom: '1px solid #F1F5F9',
                        transition: 'background 0.15s ease'
                      }}
                    >
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={isDone}
                          onChange={() => handleToggleDone(task)}
                          title={isDone ? 'Mark as Pending' : 'Mark as Done'}
                          style={{ width: '17px', height: '17px', cursor: 'pointer', accentColor: '#16A34A' }}
                        />
                      </td>
                      <td style={{ color: '#94A3B8', fontWeight: 600 }}>{idx + 1}</td>
                      <td style={{ fontWeight: 700, color: isDone ? '#15803D' : '#0F172A', wordBreak: 'break-word' }}>
                        <span style={{ textDecoration: isDone ? 'line-through' : 'none' }}>
                          {task.title}
                        </span>
                      </td>
                      <td style={{ color: '#334155', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
                        {task.work}
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span style={{
                          display: 'inline-block',
                          padding: '3px 10px',
                          borderRadius: '12px',
                          fontSize: '12px',
                          fontWeight: 700,
                          background: isDone ? '#DCFCE7' : '#FEF3C7',
                          color: isDone ? '#15803D' : '#B45309'
                        }}>
                          {isDone ? 'Done' : 'Pending'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                          <button
                            type="button"
                            className="btn-doc-action"
                            onClick={() => handleOpenEdit(task)}
                            title="Edit OPS task"
                            style={{ color: '#2563EB', borderColor: '#BFDBFE', background: '#EFF6FF' }}
                          >
                            <Edit3 size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn-doc-action delete"
                            onClick={() => handleDelete(task)}
                            title="Delete OPS task"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 5. Add / Edit OPS Task Modal */}
      {isModalOpen && createPortal(
        <div
          className="wizard-backdrop animate-fade-in"
          onClick={() => { if (!saving) setIsModalOpen(false); }}
          style={{
            position: 'fixed',
            inset: 0,
            width: '100vw',
            height: '100vh',
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
            zIndex: 1000000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px'
          }}
        >
          <div
            className="modal-card animate-scale-up"
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '500px',
              width: '100%',
              background: '#FFFFFF',
              borderRadius: '16px',
              boxShadow: '0 25px 60px -15px rgba(0, 0, 0, 0.45)',
              overflow: 'hidden'
            }}
          >
            <div className="modal-header" style={{ padding: '16px 22px', borderBottom: '1px solid #E2E8F0', background: '#F8FAFC' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{ background: '#DBEAFE', color: '#2563EB', padding: '8px', borderRadius: '10px' }}>
                  <ClipboardList size={20} />
                </div>
                <div>
                  <h3 className="modal-title" style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                    {editingTask ? 'Edit OPS Task' : 'Add New OPS Task'}
                  </h3>
                  <p className="modal-subtitle" style={{ margin: 0, fontSize: '12px', color: '#64748B' }}>
                    Enter Title and Work details
                  </p>
                </div>
              </div>
              <button
                className="wizard-close-btn"
                onClick={() => { if (!saving) setIsModalOpen(false); }}
                disabled={saving}
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveForm}>
              <div className="modal-body" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {formError && (
                  <div style={{ background: '#FEF2F2', color: '#DC2626', padding: '10px 12px', borderRadius: '8px', fontSize: '13px', fontWeight: 600 }}>
                    {formError}
                  </div>
                )}

                <div>
                  <label className="form-label" style={{ fontWeight: 700, color: '#334155', marginBottom: '6px', display: 'block' }}>
                    Title *
                  </label>
                  <input
                    ref={titleInputRef}
                    type="text"
                    className="form-control"
                    style={{ paddingLeft: '14px' }}
                    placeholder="Enter title..."
                    value={formData.title}
                    onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                    disabled={saving}
                    required
                  />
                </div>

                <div>
                  <label className="form-label" style={{ fontWeight: 700, color: '#334155', marginBottom: '6px', display: 'block' }}>
                    Work *
                  </label>
                  <textarea
                    className="form-control"
                    rows={4}
                    style={{ paddingLeft: '14px', paddingTop: '10px', resize: 'vertical' }}
                    placeholder="Enter work details..."
                    value={formData.work}
                    onChange={(e) => setFormData((prev) => ({ ...prev, work: e.target.value }))}
                    disabled={saving}
                    required
                  />
                </div>
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', padding: '14px 24px', borderTop: '1px solid #E2E8F0' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setIsModalOpen(false)}
                  disabled={saving}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-primary-coral"
                  style={{ width: 'auto', padding: '10px 20px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  disabled={saving || !formData.title.trim() || !formData.work.trim()}
                >
                  <Save size={15} />
                  <span>{saving ? 'Saving...' : (editingTask ? 'Update' : 'Save Data')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const XLSX = require('xlsx');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

const STANDARD_KEYS = [
  'utct_no', 'name', 'case_type', 'total_cases', 'case_duration',
  'total_advocates_hired', 'times_in_jail', 'advocate_name_number',
  'known_unknown_advocate', 'high_court_advocate', 'advocate_payment_advance',
  'first_advocate_by_io', 'know_case_process', 'lawyer_collects_details_evidence',
  'know_fees_reasonable', 'complete_fees_total_initially',
  'work_transparency_tracking', 'know_legal_step_correct',
  'case_prolonged_expensive', 'pairvi_knowledge_reason',
  'court_docs_fees_timing', 'know_trustworthy_platform',
  'priority_money_vs_release', 'prisoner_psychologic_survey',
  'advocates_details'
];

function formatSurvey(r) {
  if (!r) return null;
  let custom = {};
  if (r.custom_answers) {
    try {
      custom = JSON.parse(r.custom_answers);
    } catch (e) {}
  }
  let advocates_details = [];
  if (r.advocates_details) {
    try {
      advocates_details = typeof r.advocates_details === 'string' ? JSON.parse(r.advocates_details) : r.advocates_details;
    } catch (e) {
      advocates_details = [];
    }
  }
  return { ...r, advocates_details, ...custom };
}

const ADVOCATE_STANDARD_KEYS = [
  'advocate_reg_no', 'name', 'contact_number', 'office_address',
  'primary_court', 'practice_experience_years', 'case_specialization',
  'regularly_handles_undertrial_cases', 'provides_legal_aid_dlsa',
  'transparent_fee_structure', 'average_case_duration',
  'parivi_assistance_knowledge', 'remarks'
];

function formatAdvocateSurvey(r) {
  if (!r) return null;
  let custom = {};
  if (r.custom_answers) {
    try {
      custom = JSON.parse(r.custom_answers);
    } catch (e) {}
  }
  return { ...r, ...custom };
}

function extractAdvocateCustomAnswers(data, existingCustom = {}) {
  let custom = { ...existingCustom };
  if (data?.custom_answers) {
    if (typeof data.custom_answers === 'string') {
      try { custom = { ...custom, ...JSON.parse(data.custom_answers) }; } catch (e) {}
    } else if (typeof data.custom_answers === 'object') {
      custom = { ...custom, ...data.custom_answers };
    }
  }
  for (const [k, v] of Object.entries(data || {})) {
    if (!ADVOCATE_STANDARD_KEYS.includes(k) && !['id', 'created_at', 'updated_at', 'custom_answers'].includes(k)) {
      custom[k] = v;
    }
  }
  return JSON.stringify(custom);
}

function extractCustomAnswers(data, existingCustom = {}) {
  let custom = { ...existingCustom };
  if (data?.custom_answers) {
    if (typeof data.custom_answers === 'string') {
      try { custom = { ...custom, ...JSON.parse(data.custom_answers) }; } catch (e) {}
    } else if (typeof data.custom_answers === 'object') {
      custom = { ...custom, ...data.custom_answers };
    }
  }
  for (const [k, v] of Object.entries(data || {})) {
    if (!STANDARD_KEYS.includes(k) && !['id', 'created_at', 'updated_at', 'custom_answers'].includes(k)) {
      custom[k] = v;
    }
  }
  return JSON.stringify(custom);
}

// 0. Health & Root Status
app.get(['/', '/api', '/api/health'], (req, res) => {
  res.json({
    status: 'online',
    success: true,
    message: 'Survey Portal API is Live & Healthy!',
    version: '2.0.0'
  });
});

// 1. Auth Endpoint (Authenticated via SQLite database - supports any case like meet, Meet, MEET)
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const cleanUsername = (username || '').trim().toLowerCase();

  if (cleanUsername === 'sarve') {
    return res.status(401).json({
      success: false,
      message: 'Invalid Username or Password! Please use correct credentials.'
    });
  }

  const user = db.prepare('SELECT id, username, role, email FROM users WHERE LOWER(TRIM(username)) = ? AND password = ?').get(cleanUsername, password);
  if (user) {
    return res.json({
      success: true,
      token: 'survey-auth-session-token-' + user.id,
      user: {
        id: user.id,
        username: user.username,
        email: user.email || '',
        role: user.role || 'Administrator',
        displayName: 'Survey Admin'
      }
    });
  }

  // Fallback ONLY if users table has 0 rows
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get()?.c || 0;
  if (userCount === 0 && cleanUsername === 'meet' && password === 'New@1020') {
    return res.json({
      success: true,
      token: 'survey-auth-session-token-default',
      user: {
        username: 'meet',
        email: '',
        role: 'Administrator',
        displayName: 'Survey Admin'
      }
    });
  }

  return res.status(401).json({
    success: false,
    message: 'Invalid Username or Password! Please use correct credentials.'
  });
});

function maskEmailLocal(email = '') {
  const clean = String(email || '').trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean;
  const local = clean.slice(0, atIdx);
  return `${local[0]}${'*'.repeat(Math.min(5, Math.max(2, local.length - 1)))}${clean.slice(atIdx)}`;
}

async function sendLocalOtpEmail(toEmail, otpCode, purpose, username = '') {
  const isReset = purpose === 'forgot_password';
  const subject = isReset
    ? `Legal Survey Portal - Password Reset OTP (${otpCode})`
    : `Legal Survey Portal - Profile Update OTP (${otpCode})`;
  const actionLabel = isReset ? 'reset your password' : 'update your username/password';
  const text = `Hello ${username || 'User'},\n\nYour 6-digit OTP to ${actionLabel} is: ${otpCode}\n\nValid for 10 minutes.`;
  const html = `<div style="font-family:Arial,sans-serif;padding:20px;"><h2>Legal Survey Portal</h2><p>Your OTP to ${actionLabel}:</p><h1 style="letter-spacing:6px;color:#1d4ed8;">${otpCode}</h1><p>Valid for 10 minutes.</p></div>`;

  if (process.env.EMAIL_WEBHOOK_URL) {
    const r = await fetch(process.env.EMAIL_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: toEmail, subject, text, html, otp: otpCode, purpose, username })
    });
    if (!r.ok) throw new Error(`Email webhook failed (${r.status})`);
    return true;
  }
  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM || 'Legal Survey Portal <onboarding@resend.dev>', to: [toEmail], subject, html, text })
    });
    if (!r.ok) throw new Error(`Resend API failed (${r.status})`);
    return true;
  }
  throw new Error('Gmail OTP service is not configured. Set EMAIL_WEBHOOK_URL or RESEND_API_KEY.');
}

try { db.exec("ALTER TABLE users ADD COLUMN email TEXT DEFAULT ''"); } catch (e) {}

app.get('/api/auth/profile', (req, res) => {
  const userId = req.query.userId;
  const username = String(req.query.username || '').trim().toLowerCase();
  let user = userId ? db.prepare('SELECT id, username, email, role FROM users WHERE id = ?').get(userId) : null;
  if (!user && username) {
    user = db.prepare('SELECT id, username, email, role FROM users WHERE LOWER(TRIM(username)) = ?').get(username);
  }
  if (!user) return res.status(404).json({ success: false, message: 'User not found.' });
  res.json({ success: true, user: { id: user.id, username: user.username, email: user.email || '', role: user.role || 'Administrator', displayName: 'Survey Admin' } });
});

app.post('/api/auth/forgot-password/send-otp', async (req, res) => {
  const identifier = String(req.body?.identifier || '').trim().toLowerCase();
  if (!identifier) return res.status(400).json({ success: false, message: 'Username ya Gmail enter karein.' });
  const user = db.prepare('SELECT id, username, email FROM users WHERE LOWER(TRIM(username)) = ? OR LOWER(TRIM(email)) = ?').get(identifier, identifier);
  if (!user) return res.status(404).json({ success: false, message: 'User account nahi mila.' });
  const targetEmail = String(user.email || process.env.ADMIN_RECOVERY_EMAIL || '').trim();
  if (!targetEmail || !targetEmail.includes('@')) {
    return res.status(400).json({ success: false, message: 'Is account par koi Gmail registered nahi hai.' });
  }
  const otpCode = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = Date.now() + 10 * 60 * 1000;
  db.prepare("UPDATE password_otps SET used = 1 WHERE user_id = ? AND purpose = 'forgot_password' AND used = 0").run(user.id);
  const info = db.prepare('INSERT INTO password_otps (user_id, email, otp_code, purpose, expires_at) VALUES (?, ?, ?, ?, ?)').run(user.id, targetEmail, otpCode, 'forgot_password', expiresAt);
  try {
    await sendLocalOtpEmail(targetEmail, otpCode, 'forgot_password', user.username);
    res.json({ success: true, maskedEmail: maskEmailLocal(targetEmail), message: `OTP aapke Gmail (${maskEmailLocal(targetEmail)}) par bhej diya gaya hai.` });
  } catch (err) {
    db.prepare('DELETE FROM password_otps WHERE id = ?').run(info.lastInsertRowid);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/auth/forgot-password/reset', (req, res) => {
  const identifier = String(req.body?.identifier || '').trim().toLowerCase();
  const otp = String(req.body?.otp || '').trim();
  const newPassword = String(req.body?.newPassword || '');
  if (!identifier || !otp || !newPassword) return res.status(400).json({ success: false, message: 'Sabhi fields required hain.' });
  if (newPassword.length < 6) return res.status(400).json({ success: false, message: 'Password kam se kam 6 characters ka hona chahiye.' });
  const user = db.prepare('SELECT id FROM users WHERE LOWER(TRIM(username)) = ? OR LOWER(TRIM(email)) = ?').get(identifier, identifier);
  if (!user) return res.status(404).json({ success: false, message: 'User nahi mila.' });
  const rec = db.prepare("SELECT id, expires_at FROM password_otps WHERE user_id = ? AND otp_code = ? AND purpose = 'forgot_password' AND used = 0 ORDER BY id DESC LIMIT 1").get(user.id, otp);
  if (!rec || Number(rec.expires_at) < Date.now()) return res.status(400).json({ success: false, message: 'Invalid ya expired OTP!' });
  db.prepare('UPDATE password_otps SET used = 1 WHERE id = ?').run(rec.id);
  db.prepare('UPDATE users SET password = ? WHERE id = ?').run(newPassword, user.id);
  res.json({ success: true, message: 'Password successfully reset ho gaya!' });
});

app.post('/api/auth/profile/send-otp', async (req, res) => {
  const { userId, currentUsername, email } = req.body || {};
  let user = userId ? db.prepare('SELECT id, username, email FROM users WHERE id = ?').get(userId) : null;
  if (!user && currentUsername) user = db.prepare('SELECT id, username, email FROM users WHERE LOWER(TRIM(username)) = ?').get(String(currentUsername).trim().toLowerCase());
  if (!user) return res.status(404).json({ success: false, message: 'User nahi mila.' });
  const sendToEmail = String(user.email || '').trim() || String(email || '').trim();
  if (!sendToEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sendToEmail)) {
    return res.status(400).json({ success: false, message: 'Valid Gmail address enter karein.' });
  }
  const otpCode = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = Date.now() + 10 * 60 * 1000;
  db.prepare("UPDATE password_otps SET used = 1 WHERE user_id = ? AND purpose = 'profile_update' AND used = 0").run(user.id);
  const info = db.prepare('INSERT INTO password_otps (user_id, email, otp_code, purpose, expires_at) VALUES (?, ?, ?, ?, ?)').run(user.id, sendToEmail, otpCode, 'profile_update', expiresAt);
  try {
    await sendLocalOtpEmail(sendToEmail, otpCode, 'profile_update', user.username);
    res.json({ success: true, maskedEmail: maskEmailLocal(sendToEmail), message: `OTP aapke Gmail (${maskEmailLocal(sendToEmail)}) par bhej diya gaya hai.` });
  } catch (err) {
    db.prepare('DELETE FROM password_otps WHERE id = ?').run(info.lastInsertRowid);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/auth/profile/update', (req, res) => {
  const { userId, currentUsername, otp, newUsername, newPassword, newEmail } = req.body || {};
  if (!otp) return res.status(400).json({ success: false, message: 'Gmail OTP ke bina change nahi ho sakta.' });
  let user = userId ? db.prepare('SELECT id, username, email, role FROM users WHERE id = ?').get(userId) : null;
  if (!user && currentUsername) user = db.prepare('SELECT id, username, email, role FROM users WHERE LOWER(TRIM(username)) = ?').get(String(currentUsername).trim().toLowerCase());
  if (!user) return res.status(404).json({ success: false, message: 'User nahi mila.' });
  const rec = db.prepare("SELECT id, email, expires_at FROM password_otps WHERE user_id = ? AND otp_code = ? AND purpose = 'profile_update' AND used = 0 ORDER BY id DESC LIMIT 1").get(user.id, String(otp).trim());
  if (!rec || Number(rec.expires_at) < Date.now()) return res.status(400).json({ success: false, message: 'Invalid ya expired OTP!' });
  const cleanNewUser = String(newUsername || '').trim();
  if (cleanNewUser && cleanNewUser.toLowerCase() !== String(user.username).trim().toLowerCase()) {
    const dup = db.prepare('SELECT id FROM users WHERE LOWER(TRIM(username)) = ? AND id != ?').get(cleanNewUser.toLowerCase(), user.id);
    if (dup) return res.status(409).json({ success: false, message: 'Ye username pehle se use me hai.' });
  }
  const finalUsername = cleanNewUser || user.username;
  const finalEmail = user.email ? user.email : (rec.email || String(newEmail || '').trim() || '');
  db.prepare('UPDATE password_otps SET used = 1 WHERE id = ?').run(rec.id);
  if (newPassword) {
    if (String(newPassword).length < 6) return res.status(400).json({ success: false, message: 'Password kam se kam 6 characters ka hona chahiye.' });
    db.prepare('UPDATE users SET username = ?, password = ?, email = ? WHERE id = ?').run(finalUsername, newPassword, finalEmail, user.id);
  } else {
    db.prepare('UPDATE users SET username = ?, email = ? WHERE id = ?').run(finalUsername, finalEmail, user.id);
  }
  res.json({ success: true, user: { id: user.id, username: finalUsername, email: finalEmail, role: user.role || 'Administrator', displayName: 'Survey Admin' }, message: 'Profile updated successfully!' });
});

app.post('/api/auth/profile/change-email/send-old-otp', async (req, res) => {
  const { userId, currentUsername } = req.body || {};
  let user = userId ? db.prepare('SELECT id, username, email FROM users WHERE id = ?').get(userId) : null;
  if (!user && currentUsername) user = db.prepare('SELECT id, username, email FROM users WHERE LOWER(TRIM(username)) = ?').get(String(currentUsername).trim().toLowerCase());
  if (!user || !user.email) return res.status(400).json({ success: false, message: 'Koi purana registered Gmail nahi mila.' });
  const otpCode = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = Date.now() + 10 * 60 * 1000;
  db.prepare("UPDATE password_otps SET used = 1 WHERE user_id = ? AND purpose IN ('change_email_old', 'change_email_new') AND used != 1").run(user.id);
  const info = db.prepare('INSERT INTO password_otps (user_id, email, otp_code, purpose, expires_at) VALUES (?, ?, ?, ?, ?)').run(user.id, user.email, otpCode, 'change_email_old', expiresAt);
  try {
    await sendLocalOtpEmail(user.email, otpCode, 'profile_update', user.username);
    res.json({ success: true, maskedOldEmail: maskEmailLocal(user.email), message: `Step 1: OTP aapke purane Gmail (${maskEmailLocal(user.email)}) par bhej diya gaya hai.` });
  } catch (err) {
    db.prepare('DELETE FROM password_otps WHERE id = ?').run(info.lastInsertRowid);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/auth/profile/change-email/verify-old-and-send-new-otp', async (req, res) => {
  const { userId, currentUsername, oldOtp, newEmail } = req.body || {};
  const cleanNewEmail = String(newEmail || '').trim();
  if (!oldOtp) return res.status(400).json({ success: false, message: 'Old Gmail OTP required hai.' });
  if (!cleanNewEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanNewEmail)) return res.status(400).json({ success: false, message: 'Valid New Gmail enter karein.' });
  let user = userId ? db.prepare('SELECT id, username, email FROM users WHERE id = ?').get(userId) : null;
  if (!user && currentUsername) user = db.prepare('SELECT id, username, email FROM users WHERE LOWER(TRIM(username)) = ?').get(String(currentUsername).trim().toLowerCase());
  if (!user) return res.status(404).json({ success: false, message: 'User nahi mila.' });
  if (String(user.email || '').trim().toLowerCase() === cleanNewEmail.toLowerCase()) return res.status(400).json({ success: false, message: 'New Gmail purane Gmail se alag hona chahiye.' });
  const oldRec = db.prepare("SELECT id, expires_at FROM password_otps WHERE user_id = ? AND otp_code = ? AND purpose = 'change_email_old' AND used = 0 ORDER BY id DESC LIMIT 1").get(user.id, String(oldOtp).trim());
  if (!oldRec || Number(oldRec.expires_at) < Date.now()) return res.status(400).json({ success: false, message: 'Old Gmail OTP invalid ya expired hai!' });
  const newOtpCode = String(Math.floor(100000 + Math.random() * 900000));
  const newExpiresAt = Date.now() + 10 * 60 * 1000;
  db.prepare("UPDATE password_otps SET used = 1 WHERE user_id = ? AND purpose = 'change_email_new' AND used = 0").run(user.id);
  const info = db.prepare('INSERT INTO password_otps (user_id, email, otp_code, purpose, expires_at) VALUES (?, ?, ?, ?, ?)').run(user.id, cleanNewEmail, newOtpCode, 'change_email_new', newExpiresAt);
  try {
    await sendLocalOtpEmail(cleanNewEmail, newOtpCode, 'profile_update', user.username);
    db.prepare('UPDATE password_otps SET used = 2, expires_at = ? WHERE id = ?').run(Date.now() + 15 * 60 * 1000, oldRec.id);
    res.json({ success: true, maskedNewEmail: maskEmailLocal(cleanNewEmail), message: `Old Gmail verify ho gaya! Ab OTP naye Gmail (${maskEmailLocal(cleanNewEmail)}) par bheja gaya hai.` });
  } catch (err) {
    db.prepare('DELETE FROM password_otps WHERE id = ?').run(info.lastInsertRowid);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/auth/profile/change-email/confirm', (req, res) => {
  const { userId, currentUsername, newEmail, newOtp } = req.body || {};
  const cleanNewEmail = String(newEmail || '').trim();
  if (!cleanNewEmail || !newOtp) return res.status(400).json({ success: false, message: 'New Gmail aur OTP required hain.' });
  let user = userId ? db.prepare('SELECT id, username, email, role FROM users WHERE id = ?').get(userId) : null;
  if (!user && currentUsername) user = db.prepare('SELECT id, username, email, role FROM users WHERE LOWER(TRIM(username)) = ?').get(String(currentUsername).trim().toLowerCase());
  if (!user) return res.status(404).json({ success: false, message: 'User nahi mila.' });
  const oldVerified = db.prepare("SELECT id, expires_at FROM password_otps WHERE user_id = ? AND purpose = 'change_email_old' AND used = 2 ORDER BY id DESC LIMIT 1").get(user.id);
  if (!oldVerified || Number(oldVerified.expires_at) < Date.now()) return res.status(400).json({ success: false, message: 'Pehle Old Gmail OTP verify karein.' });
  const newRec = db.prepare("SELECT id, expires_at FROM password_otps WHERE user_id = ? AND LOWER(TRIM(email)) = ? AND otp_code = ? AND purpose = 'change_email_new' AND used = 0 ORDER BY id DESC LIMIT 1").get(user.id, cleanNewEmail.toLowerCase(), String(newOtp).trim());
  if (!newRec || Number(newRec.expires_at) < Date.now()) return res.status(400).json({ success: false, message: 'New Gmail OTP invalid ya expired hai!' });
  db.prepare('UPDATE password_otps SET used = 1 WHERE id IN (?, ?)').run(oldVerified.id, newRec.id);
  db.prepare('UPDATE users SET email = ? WHERE id = ?').run(cleanNewEmail, user.id);
  res.json({ success: true, user: { id: user.id, username: user.username, email: cleanNewEmail, role: user.role || 'Administrator', displayName: 'Survey Admin' }, message: 'Registered Gmail successfully change ho gaya!' });
});

// 2. Check UT/CT No uniqueness (query param ?no=...)
app.get('/api/survey/check-utct', (req, res) => {
  const utctNo = (req.query.no || req.query.utctNo || '').trim();
  const currentId = req.query.excludeId;

  if (!utctNo) {
    return res.json({ exists: false, message: 'No UT/CT No provided' });
  }

  let query = 'SELECT id, utct_no, name FROM prisoner_surveys WHERE LOWER(TRIM(utct_no)) = LOWER(TRIM(?))';
  let params = [utctNo];

  if (currentId) {
    query += ' AND id != ?';
    params.push(currentId);
  }

  const existing = db.prepare(query).get(...params);
  if (existing) {
    return res.json({
      exists: true,
      message: `UT/CT No. "${utctNo}" already exists in database (Prisoner: ${existing.name})!`,
      survey: existing
    });
  }

  return res.json({ exists: false, message: 'UT/CT No. is available.' });
});

// 3. Get all Surveys with search filter
app.get('/api/survey/list', (req, res) => {
  const search = (req.query.q || '').trim();
  let query = 'SELECT * FROM prisoner_surveys';
  let params = [];

  if (search) {
    query += ` WHERE 
      utct_no LIKE ? OR 
      name LIKE ? OR 
      case_type LIKE ? OR 
      advocate_name_number LIKE ? OR
      prisoner_psychologic_survey LIKE ? OR
      custom_answers LIKE ?
    `;
    const searchPattern = `%${search}%`;
    params = [searchPattern, searchPattern, searchPattern, searchPattern, searchPattern, searchPattern];
  }

  query += ' ORDER BY id DESC';

  const rows = db.prepare(query).all(...params);
  const surveys = rows.map(formatSurvey);
  res.json({ success: true, count: surveys.length, data: surveys });
});

// 4. Get single survey by id
app.get('/api/survey/:id', (req, res) => {
  const survey = db.prepare('SELECT * FROM prisoner_surveys WHERE id = ?').get(req.params.id);
  if (!survey) {
    return res.status(404).json({ success: false, message: 'Survey not found' });
  }
  res.json({ success: true, data: formatSurvey(survey) });
});

// 5. Add new Survey
app.post('/api/survey/add', (req, res) => {
  try {
    const data = req.body;
    if (!data.utct_no || !data.utct_no.trim()) {
      return res.status(400).json({ success: false, message: 'UT/CT No. is required!' });
    }
    if (!data.name || !data.name.trim()) {
      return res.status(400).json({ success: false, message: 'Prisoner Name is required!' });
    }

    // Check duplicate UT/CT No
    const existing = db.prepare('SELECT id FROM prisoner_surveys WHERE LOWER(TRIM(utct_no)) = LOWER(TRIM(?))').get(data.utct_no);
    if (existing) {
      return res.status(400).json({
        success: false,
        message: `UT/CT No. "${data.utct_no}" already exists in the database! Duplicate entries are not allowed.`
      });
    }

    const customJson = extractCustomAnswers(data);

    const insert = db.prepare(`
      INSERT INTO prisoner_surveys (
        utct_no, name, case_type, total_cases, case_duration,
        total_advocates_hired, times_in_jail, advocate_name_number,
        advocates_details,
        known_unknown_advocate, high_court_advocate, advocate_payment_advance,
        first_advocate_by_io, know_case_process, lawyer_collects_details_evidence,
        know_fees_reasonable, complete_fees_total_initially,
        work_transparency_tracking, know_legal_step_correct,
        case_prolonged_expensive, pairvi_knowledge_reason,
        court_docs_fees_timing, know_trustworthy_platform,
        priority_money_vs_release, prisoner_psychologic_survey,
        custom_answers
      ) VALUES (
        @utct_no, @name, @case_type, @total_cases, @case_duration,
        @total_advocates_hired, @times_in_jail, @advocate_name_number,
        @advocates_details,
        @known_unknown_advocate, @high_court_advocate, @advocate_payment_advance,
        @first_advocate_by_io, @know_case_process, @lawyer_collects_details_evidence,
        @know_fees_reasonable, @complete_fees_total_initially,
        @work_transparency_tracking, @know_legal_step_correct,
        @case_prolonged_expensive, @pairvi_knowledge_reason,
        @court_docs_fees_timing, @know_trustworthy_platform,
        @priority_money_vs_release, @prisoner_psychologic_survey,
        @custom_answers
      )
    `);

    const result = insert.run({
      utct_no: (data.utct_no || '').trim(),
      name: (data.name || '').trim(),
      case_type: Array.isArray(data.case_type) ? data.case_type.join(', ') : (data.case_type || ''),
      total_cases: Number(data.total_cases) || 0,
      case_duration: data.case_duration || '',
      total_advocates_hired: Number(data.total_advocates_hired) || 0,
      times_in_jail: Number(data.times_in_jail) || 0,
      advocate_name_number: data.advocate_name_number || '',
      advocates_details: typeof data.advocates_details === 'string' ? data.advocates_details : JSON.stringify(data.advocates_details || []),
      known_unknown_advocate: data.known_unknown_advocate || '',
      high_court_advocate: data.high_court_advocate || '',
      advocate_payment_advance: data.advocate_payment_advance || '',
      first_advocate_by_io: data.first_advocate_by_io || '',
      know_case_process: data.know_case_process || '',
      lawyer_collects_details_evidence: data.lawyer_collects_details_evidence || '',
      know_fees_reasonable: data.know_fees_reasonable || '',
      complete_fees_total_initially: data.complete_fees_total_initially || '',
      work_transparency_tracking: data.work_transparency_tracking || '',
      know_legal_step_correct: data.know_legal_step_correct || '',
      case_prolonged_expensive: data.case_prolonged_expensive || '',
      pairvi_knowledge_reason: data.pairvi_knowledge_reason || '',
      court_docs_fees_timing: data.court_docs_fees_timing || '',
      know_trustworthy_platform: data.know_trustworthy_platform || '',
      priority_money_vs_release: data.priority_money_vs_release || '',
      prisoner_psychologic_survey: data.prisoner_psychologic_survey || '',
      custom_answers: customJson
    });

    const newRecord = db.prepare('SELECT * FROM prisoner_surveys WHERE id = ?').get(result.lastInsertRowid);
    res.json({ success: true, message: 'Prisoner survey saved successfully!', data: formatSurvey(newRecord) });
  } catch (err) {
    console.error('Error adding survey:', err);
    res.status(500).json({ success: false, message: err.message || 'Internal server error' });
  }
});

// 6. Update survey
app.put('/api/survey/:id', (req, res) => {
  try {
    const id = req.params.id;
    const data = req.body;

    const existing = db.prepare('SELECT * FROM prisoner_surveys WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Survey not found' });
    }

    // Check duplicate UT/CT No excluding current id
    if (data.utct_no) {
      const duplicate = db.prepare('SELECT id FROM prisoner_surveys WHERE LOWER(TRIM(utct_no)) = LOWER(TRIM(?)) AND id != ?').get(data.utct_no, id);
      if (duplicate) {
        return res.status(400).json({ success: false, message: `UT/CT No. "${data.utct_no}" already exists in another record!` });
      }
    }

    let existingCustom = {};
    if (existing.custom_answers) {
      try { existingCustom = JSON.parse(existing.custom_answers); } catch (e) {}
    }
    const customJson = extractCustomAnswers(data, existingCustom);

    const update = db.prepare(`
      UPDATE prisoner_surveys SET
        utct_no = @utct_no,
        name = @name,
        case_type = @case_type,
        total_cases = @total_cases,
        case_duration = @case_duration,
        total_advocates_hired = @total_advocates_hired,
        times_in_jail = @times_in_jail,
        advocate_name_number = @advocate_name_number,
        advocates_details = @advocates_details,
        known_unknown_advocate = @known_unknown_advocate,
        high_court_advocate = @high_court_advocate,
        advocate_payment_advance = @advocate_payment_advance,
        first_advocate_by_io = @first_advocate_by_io,
        know_case_process = @know_case_process,
        lawyer_collects_details_evidence = @lawyer_collects_details_evidence,
        know_fees_reasonable = @know_fees_reasonable,
        complete_fees_total_initially = @complete_fees_total_initially,
        work_transparency_tracking = @work_transparency_tracking,
        know_legal_step_correct = @know_legal_step_correct,
        case_prolonged_expensive = @case_prolonged_expensive,
        pairvi_knowledge_reason = @pairvi_knowledge_reason,
        court_docs_fees_timing = @court_docs_fees_timing,
        know_trustworthy_platform = @know_trustworthy_platform,
        priority_money_vs_release = @priority_money_vs_release,
        prisoner_psychologic_survey = @prisoner_psychologic_survey,
        custom_answers = @custom_answers,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = @id
    `);

    update.run({
      id,
      utct_no: (data.utct_no || '').trim(),
      name: (data.name || '').trim(),
      case_type: Array.isArray(data.case_type) ? data.case_type.join(', ') : (data.case_type || ''),
      total_cases: Number(data.total_cases) || 0,
      case_duration: data.case_duration || '',
      total_advocates_hired: Number(data.total_advocates_hired) || 0,
      times_in_jail: Number(data.times_in_jail) || 0,
      advocate_name_number: data.advocate_name_number || '',
      advocates_details: typeof data.advocates_details === 'string' ? data.advocates_details : JSON.stringify(data.advocates_details || []),
      known_unknown_advocate: data.known_unknown_advocate || '',
      high_court_advocate: data.high_court_advocate || '',
      advocate_payment_advance: data.advocate_payment_advance || '',
      first_advocate_by_io: data.first_advocate_by_io || '',
      know_case_process: data.know_case_process || '',
      lawyer_collects_details_evidence: data.lawyer_collects_details_evidence || '',
      know_fees_reasonable: data.know_fees_reasonable || '',
      complete_fees_total_initially: data.complete_fees_total_initially || '',
      work_transparency_tracking: data.work_transparency_tracking || '',
      know_legal_step_correct: data.know_legal_step_correct || '',
      case_prolonged_expensive: data.case_prolonged_expensive || '',
      pairvi_knowledge_reason: data.pairvi_knowledge_reason || '',
      court_docs_fees_timing: data.court_docs_fees_timing || '',
      know_trustworthy_platform: data.know_trustworthy_platform || '',
      priority_money_vs_release: data.priority_money_vs_release || '',
      prisoner_psychologic_survey: data.prisoner_psychologic_survey || '',
      custom_answers: customJson
    });

    const updatedRecord = db.prepare('SELECT * FROM prisoner_surveys WHERE id = ?').get(id);
    res.json({ success: true, message: 'Survey updated successfully!', data: formatSurvey(updatedRecord) });
  } catch (err) {
    console.error('Error updating survey:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Delete survey
app.delete('/api/survey/:id', (req, res) => {
  try {
    const result = db.prepare('DELETE FROM prisoner_surveys WHERE id = ?').run(req.params.id);
    if (result.changes === 0) {
      return res.status(404).json({ success: false, message: 'Survey record not found' });
    }
    res.json({ success: true, message: 'Survey record deleted successfully!' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 8. Dynamic Download Excel with Question Headers
app.get('/api/survey/export/excel', (req, res) => {
  try {
    const search = (req.query.q || '').trim();
    let query = 'SELECT * FROM prisoner_surveys';
    let params = [];

    if (search) {
      query += ` WHERE utct_no LIKE ? OR name LIKE ? OR case_type LIKE ? OR advocate_name_number LIKE ?`;
      const searchPattern = `%${search}%`;
      params = [searchPattern, searchPattern, searchPattern, searchPattern];
    }
    query += ' ORDER BY id ASC';

    const records = db.prepare(query).all(...params).map(formatSurvey);
    const questions = db.prepare('SELECT * FROM questions ORDER BY order_num ASC, id ASC').all();

    // Helper to format a single advocate card into readable string
    const formatAdv = (a, aIdx) => {
      if (!a) return '';
      const parts = [];
      if (a.name) parts.push(`Name: ${String(a.name).trim()}`);
      if (a.fee) parts.push(`Fee: ₹${a.fee}`);
      if (a.experience) parts.push(`Exp: ${a.experience}`);
      if (a.known) parts.push(`Known: ${a.known}`);
      if (a.court_type) parts.push(`Court: ${a.court_type}`);
      return `[${aIdx + 1}] ${parts.join(' | ')}`;
    };

    // Map records to rows dynamically based on questions configured (Multi-advocate row expansion)
    const excelRows = [];

    records.forEach((r, recordIndex) => {
      let advocateList = [];
      if (r.advocates_details) {
        try {
          advocateList = typeof r.advocates_details === 'string' ? JSON.parse(r.advocates_details) : r.advocates_details;
        } catch (e) {}
      }
      if (!Array.isArray(advocateList)) advocateList = [];
      advocateList = advocateList.filter((a) => a && (a.name || a.fee || a.experience || a.known || a.court_type));

      let utctVal = r.utct_no || '';
      let nameVal = r.name || '';

      const firstRow = { 'S.No': recordIndex + 1 };
      questions.forEach((q, idx) => {
        const cleanLabel = (q.label || '').replace(/^\d+[\)\.\-]\s*/, '').trim();
        const header = `${q.order_num ?? idx + 1}) ${cleanLabel}`;
        let val = r[q.key];
        if (val === undefined || val === null || val === '') {
          if (r.custom_answers) {
            try {
              const ca = typeof r.custom_answers === 'string' ? JSON.parse(r.custom_answers) : r.custom_answers;
              if (ca[q.key] !== undefined && ca[q.key] !== null) val = ca[q.key];
            } catch (e) {}
          }
        }
        if (val === undefined || val === null) val = '';
        if (Array.isArray(val)) val = val.join(', ');

        if (q.key === 'utct_no') {
          utctVal = val || utctVal;
          firstRow[header] = utctVal;
        } else if (q.key === 'name') {
          nameVal = val || nameVal;
          firstRow[header] = nameVal;
        } else if (q.key === 'advocate_name_number') {
          if (advocateList.length > 0) {
            firstRow[header] = formatAdv(advocateList[0], 0);
          } else {
            firstRow[header] = val;
          }
        } else {
          firstRow[header] = val;
        }
      });

      firstRow['Survey Date & Time'] = r.created_at || '';
      excelRows.push(firstRow);

      if (advocateList.length > 1) {
        for (let k = 1; k < advocateList.length; k++) {
          const subRow = { 'S.No': '' };
          questions.forEach((q, idx) => {
            const cleanLabel = (q.label || '').replace(/^\d+[\)\.\-]\s*/, '').trim();
            const header = `${q.order_num ?? idx + 1}) ${cleanLabel}`;
            if (q.key === 'utct_no') {
              subRow[header] = utctVal;
            } else if (q.key === 'name') {
              subRow[header] = nameVal;
            } else if (q.key === 'advocate_name_number') {
              subRow[header] = formatAdv(advocateList[k], k);
            } else {
              subRow[header] = '';
            }
          });
          subRow['Survey Date & Time'] = '';
          excelRows.push(subRow);
        }
      }
    });

    const worksheet = XLSX.utils.json_to_sheet(excelRows);

    // Calculate dynamic column widths
    const colWidths = [{ wch: 6 }];
    questions.forEach((q, idx) => {
      const cleanLabel = (q.label || '').replace(/^\d+[\)\.\-]\s*/, '').trim();
      const header = `${q.order_num ?? idx + 1}) ${cleanLabel}`;
      colWidths.push({ wch: Math.min(Math.max(header.length + 4, 18), 45) });
    });
    colWidths.push({ wch: 22 });
    worksheet['!cols'] = colWidths;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Prisoner Survey Data');

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Prisoner_Survey_Report_${Date.now()}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    console.error('Error exporting excel:', err);
    res.status(500).json({ success: false, message: 'Failed to export excel report.' });
  }
});

// 9. Case Types CRUD
app.get('/api/case-types', (req, res) => {
  try {
    const list = db.prepare('SELECT * FROM case_types ORDER BY name ASC').all();
    res.json({ success: true, data: list });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/case-types', (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Case type name is required' });
    }
    const cleanName = name.trim();
    const existing = db.prepare('SELECT id FROM case_types WHERE LOWER(name) = LOWER(?)').get(cleanName);
    if (existing) {
      return res.status(400).json({ success: false, message: 'Case type already exists!' });
    }
    const result = db.prepare('INSERT INTO case_types (name) VALUES (?)').run(cleanName);
    const created = db.prepare('SELECT * FROM case_types WHERE id = ?').get(result.lastInsertRowid);
    res.json({ success: true, message: 'Case type added successfully', data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/case-types/:id', (req, res) => {
  try {
    const result = db.prepare('DELETE FROM case_types WHERE id = ?').run(req.params.id);
    if (result.changes === 0) {
      return res.status(404).json({ success: false, message: 'Case type not found' });
    }
    res.json({ success: true, message: 'Case type removed successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 9b. Court Types CRUD (Add, Edit, Delete, List)
app.get('/api/court-types', (req, res) => {
  try {
    const list = db.prepare('SELECT * FROM court_types ORDER BY id ASC').all();
    res.json({ success: true, data: list });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/court-types', (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Court type name is required' });
    }
    const cleanName = name.trim();
    const existing = db.prepare('SELECT id FROM court_types WHERE LOWER(name) = LOWER(?)').get(cleanName);
    if (existing) {
      return res.status(400).json({ success: false, message: 'Court type already exists!' });
    }
    const result = db.prepare('INSERT INTO court_types (name) VALUES (?)').run(cleanName);
    const created = db.prepare('SELECT * FROM court_types WHERE id = ?').get(result.lastInsertRowid);
    res.json({ success: true, message: 'Court type added successfully', data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/court-types/:id', (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Court type name is required' });
    }
    const cleanName = name.trim();
    const id = req.params.id;
    const existing = db.prepare('SELECT id FROM court_types WHERE LOWER(name) = LOWER(?) AND id != ?').get(cleanName, id);
    if (existing) {
      return res.status(400).json({ success: false, message: 'Court type already exists with this name!' });
    }
    const result = db.prepare('UPDATE court_types SET name = ? WHERE id = ?').run(cleanName, id);
    if (result.changes === 0) {
      return res.status(404).json({ success: false, message: 'Court type not found' });
    }
    res.json({ success: true, message: 'Court type updated successfully', data: { id: Number(id), name: cleanName } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/court-types/:id', (req, res) => {
  try {
    const result = db.prepare('DELETE FROM court_types WHERE id = ?').run(req.params.id);
    if (result.changes === 0) {
      return res.status(404).json({ success: false, message: 'Court type not found' });
    }
    res.json({ success: true, message: 'Court type removed successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 9b. Advocate Types CRUD (Dropdown Options)
app.get('/api/advocate-types', (req, res) => {
  try {
    const list = db.prepare('SELECT * FROM advocate_types ORDER BY id ASC').all();
    res.json({ success: true, data: list });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/advocate-types', (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Advocate type name is required' });
    }
    const cleanName = name.trim();
    const existing = db.prepare('SELECT id FROM advocate_types WHERE LOWER(name) = LOWER(?)').get(cleanName);
    if (existing) {
      return res.status(400).json({ success: false, message: 'Advocate type already exists!' });
    }
    const result = db.prepare('INSERT INTO advocate_types (name) VALUES (?)').run(cleanName);
    const created = db.prepare('SELECT * FROM advocate_types WHERE id = ?').get(result.lastInsertRowid);
    res.json({ success: true, message: 'Advocate type added successfully', data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/advocate-types/:id', (req, res) => {
  try {
    const { name } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ success: false, message: 'Advocate type name is required' });
    }
    const cleanName = name.trim();
    const id = req.params.id;
    const existing = db.prepare('SELECT id FROM advocate_types WHERE LOWER(name) = LOWER(?) AND id != ?').get(cleanName, id);
    if (existing) {
      return res.status(400).json({ success: false, message: 'Advocate type already exists with this name!' });
    }
    const result = db.prepare('UPDATE advocate_types SET name = ? WHERE id = ?').run(cleanName, id);
    if (result.changes === 0) {
      return res.status(404).json({ success: false, message: 'Advocate type not found' });
    }
    res.json({ success: true, message: 'Advocate type updated successfully', data: { id: Number(id), name: cleanName } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/advocate-types/:id', (req, res) => {
  try {
    const result = db.prepare('DELETE FROM advocate_types WHERE id = ?').run(req.params.id);
    if (result.changes === 0) {
      return res.status(404).json({ success: false, message: 'Advocate type not found' });
    }
    res.json({ success: true, message: 'Advocate type removed successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 10. Questions CRUD & Numbering Management
app.get('/api/questions', (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM questions ORDER BY order_num ASC, id ASC').all();
    const formatted = rows.map((q) => {
      let options = null;
      if (q.options) {
        try {
          options = JSON.parse(q.options);
        } catch (e) {
          options = q.options.split(',').map((s) => s.trim()).filter(Boolean);
        }
      }
      return {
        ...q,
        required: Boolean(q.required),
        is_custom: Boolean(q.is_custom),
        has_remark: Boolean(q.has_remark),
        options
      };
    });
    res.json({ success: true, count: formatted.length, data: formatted });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/questions', (req, res) => {
  try {
    let { order_num, label, placeholder, type, options, required, note, key, has_remark } = req.body;
    if (!label || !label.trim()) {
      return res.status(400).json({ success: false, message: 'Question label / text is required' });
    }

    // Determine order_num
    if (!order_num || isNaN(order_num)) {
      const maxOrder = db.prepare('SELECT MAX(order_num) as max_o FROM questions').get().max_o;
      order_num = (maxOrder || 0) + 1;
    } else {
      order_num = Number(order_num);
    }

    // Format options as JSON string
    let optionsStr = null;
    if (Array.isArray(options)) {
      optionsStr = JSON.stringify(options);
    } else if (typeof options === 'string' && options.trim()) {
      optionsStr = JSON.stringify(options.split(',').map((s) => s.trim()).filter(Boolean));
    }

    // Generate unique key if not supplied
    if (!key || !key.trim()) {
      const slug = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30);
      key = `custom_${slug}_${Date.now()}`;
    } else {
      key = key.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
      const existingKey = db.prepare('SELECT id FROM questions WHERE key = ?').get(key);
      if (existingKey) {
        key = `${key}_${Date.now()}`;
      }
    }

    const insert = db.prepare(`
      INSERT INTO questions (order_num, key, label, placeholder, type, options, required, note, is_custom, has_remark)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);

    const result = insert.run(
      order_num,
      key,
      label.trim(),
      placeholder ? placeholder.trim() : '',
      type || 'text',
      optionsStr,
      required ? 1 : 0,
      note ? note.trim() : '',
      has_remark ? 1 : 0
    );

    const created = db.prepare('SELECT * FROM questions WHERE id = ?').get(result.lastInsertRowid);
    res.json({
      success: true,
      message: 'Question added successfully',
      data: {
        ...created,
        required: Boolean(created.required),
        has_remark: Boolean(created.has_remark),
        options: optionsStr ? JSON.parse(optionsStr) : null
      }
    });
  } catch (err) {
    console.error('Error adding question:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/questions/:id', (req, res) => {
  try {
    const id = req.params.id;
    const existing = db.prepare('SELECT * FROM questions WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Question not found' });
    }

    let { order_num, label, placeholder, type, options, required, note, has_remark } = req.body;

    const newOrderNum = (order_num !== undefined && !isNaN(order_num)) ? Number(order_num) : existing.order_num;
    const newLabel = label !== undefined ? label.trim() : existing.label;
    const newPlaceholder = placeholder !== undefined ? placeholder.trim() : existing.placeholder;
    const newType = type || existing.type;
    const newRequired = required !== undefined ? (required ? 1 : 0) : existing.required;
    const newNote = note !== undefined ? note.trim() : existing.note;
    const newHasRemark = has_remark !== undefined ? (has_remark ? 1 : 0) : (existing.has_remark ? 1 : 0);

    let optionsStr = existing.options;
    if (options !== undefined) {
      if (Array.isArray(options)) {
        optionsStr = JSON.stringify(options);
      } else if (typeof options === 'string') {
        optionsStr = JSON.stringify(options.split(',').map((s) => s.trim()).filter(Boolean));
      } else {
        optionsStr = null;
      }
    }

    db.prepare(`
      UPDATE questions SET
        order_num = ?,
        label = ?,
        placeholder = ?,
        type = ?,
        options = ?,
        required = ?,
        note = ?,
        has_remark = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(newOrderNum, newLabel, newPlaceholder, newType, optionsStr, newRequired, newNote, newHasRemark, id);

    const updated = db.prepare('SELECT * FROM questions WHERE id = ?').get(id);
    res.json({
      success: true,
      message: 'Question updated successfully',
      data: {
        ...updated,
        required: Boolean(updated.required),
        has_remark: Boolean(updated.has_remark),
        options: optionsStr ? JSON.parse(optionsStr) : null
      }
    });
  } catch (err) {
    console.error('Error updating question:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/questions/:id', (req, res) => {
  try {
    const id = req.params.id;
    const qRecord = db.prepare('SELECT order_num, key FROM questions WHERE id = ?').get(id);
    if (qRecord && (Number(qRecord.order_num) <= 3 || ['utct_no', 'name', 'case_type'].includes(qRecord.key))) {
      return res.status(400).json({
        success: false,
        message: 'Question #1 (UT/CT No), #2 (Name), and #3 (Case Type) are permanent core questions and cannot be deleted.'
      });
    }
    const result = db.prepare('DELETE FROM questions WHERE id = ?').run(id);
    if (result.changes === 0) {
      return res.status(404).json({ success: false, message: 'Question not found' });
    }
    res.json({ success: true, message: 'Question deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Batch reorder / set numbering
app.post('/api/questions/reorder', (req, res) => {
  try {
    const { items } = req.body; // array of { id, order_num, label? }
    if (!Array.isArray(items)) {
      return res.status(400).json({ success: false, message: 'Items array required' });
    }

    const updateStmt = db.prepare('UPDATE questions SET order_num = ?, label = COALESCE(?, label) WHERE id = ?');
    const updateMany = db.transaction((list) => {
      for (const item of list) {
        updateStmt.run(Number(item.order_num), item.label || null, item.id);
      }
    });
    updateMany(items);

    const updatedList = db.prepare('SELECT * FROM questions ORDER BY order_num ASC, id ASC').all();
    res.json({ success: true, message: 'Question numbering updated successfully', data: updatedList });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Reset questions to default 24
app.post('/api/questions/reset', (req, res) => {
  try {
    db.prepare('DELETE FROM questions').run();
    // Re-run db init seed
    const { initDB } = require('./db');
    // Note: initDB was already executed, we can re-insert defaults
    const defaultQuestions = [
      { order_num: 1, key: 'utct_no', label: '1) UT/CT No.', placeholder: 'e.g. UT/2026/104 or CT/2026/89', type: 'text', required: 1, options: null, note: 'Note:- Unique ID. System will verify against database before proceeding.', is_custom: 0 },
      { order_num: 2, key: 'name', label: '2) Name', placeholder: 'Enter prisoner full name', type: 'text', required: 1, options: null, note: 'Note:- Please enter prisoner full name.', is_custom: 0 },
      { order_num: 3, key: 'case_type', label: '3) Case type / how you type of advocate to hire', placeholder: 'Select one or more case types', type: 'multi-select', required: 1, options: null, note: 'Note:- You can select multiple case types from the dropdown managed on the home page.', is_custom: 0 },
      { order_num: 4, key: 'total_cases', label: '4) Total number of cases', placeholder: 'e.g. 1, 2, 3', type: 'number', required: 1, options: null, note: 'Note:- Input only Numbers', is_custom: 0 },
      { order_num: 5, key: 'case_duration', label: '5) How long these cases are running', placeholder: 'e.g. 6 Months, 2 Years, 1 Year 4 Months', type: 'text', required: 1, options: null, note: 'Note:- Specify duration (months / years).', is_custom: 0 },
      { order_num: 6, key: 'total_advocates_hired', label: '6) Total advocate hired till date', placeholder: 'e.g. 0, 1, 2', type: 'number', required: 1, options: null, note: 'Note:- Input only Numbers', is_custom: 0 },
      { order_num: 7, key: 'times_in_jail', label: '7) How many time come to jail', placeholder: 'e.g. 1, 2, 3', type: 'number', required: 1, options: null, note: 'Note:- Input only Numbers', is_custom: 0 },
      { order_num: 8, key: 'advocate_name_number', label: '8) Advocate name and number', placeholder: 'e.g. Adv. R.K. Gupta (+91 9876543210)', type: 'text', required: 0, options: null, note: 'Note:- Enter current or previous advocate name and phone number.', is_custom: 0 },
      { order_num: 9, key: 'known_unknown_advocate', label: '9) Known / unknown Advocate', placeholder: 'Known or Unknown', type: 'yesno_or_choice', required: 0, options: JSON.stringify(['Known', 'Unknown', 'Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 10, key: 'high_court_advocate', label: '10) High court advocate', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 11, key: 'advocate_payment_advance', label: '11) Advocate payment advance', placeholder: "Type 'Yes' or 'No'", type: 'yesno_advance', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 12, key: 'first_advocate_by_io', label: '12) First Advocate hired by IO', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 13, key: 'know_case_process', label: '13) Do you know process, when case started, first and next step', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 14, key: 'lawyer_collects_details_evidence', label: '14) Does your lawyer ask, all details about your case, and collect evidence', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 15, key: 'know_fees_reasonable', label: '15) How do you know, lawyer jo fees le raha hai, vo sahi hai', placeholder: 'Yes or No / Details', type: 'yesno_text', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 16, key: 'complete_fees_total_initially', label: '16) Does it give, complete fees total, initially', placeholder: "Type 'Yes' or 'No'", type: 'yesno_advance', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No (If Yes, specify complete fees amount)', is_custom: 0 },
      { order_num: 17, key: 'work_transparency_tracking', label: '17) Work transparency and tracking of lawyer work', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 18, key: 'know_legal_step_correct', label: '18) Kya apko pata hai, jo legal step lawyer process kar raha hai, vo sab sahi hai, kuch miss toh nahi kar raha', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 19, key: 'case_prolonged_expensive', label: '19) Because of some extra unwanted step, kya lawyer ki wajah se, case lamba chala aur expensive ho gaya', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 20, key: 'pairvi_knowledge_reason', label: '20) Parivi karwane ko knowledge hai ya nahi, aur kyun parivi karta hai', placeholder: 'Yes or No / Details', type: 'yesno_text', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 21, key: 'court_docs_fees_timing', label: '21) Court ke doc kyun nikalte hai, and uski fees pata hai, aur kya vo aapko time pe miljate hai', placeholder: 'Yes or No / Details', type: 'yesno_text', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 22, key: 'know_trustworthy_platform', label: '22) Do you know any platform, jo aapko pairvi karne wala de, and jo guarantee de ki, jo adv provide karega, jo trustworthy hoga', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 },
      { order_num: 23, key: 'priority_money_vs_release', label: '23) Your priority, ki paise bachana hai ya jail se bahar jaldi jana hai', placeholder: 'Select priority', type: 'choice_text', required: 0, options: JSON.stringify(['Jail se bahar jaldi jana', 'Paise bachana']), note: 'Note:- Please select only one of the 2 options: Jail se bahar jaldi jana OR Paise bachana', is_custom: 0 },
      { order_num: 24, key: 'prisoner_psychologic_survey', label: '24) Prisoner psychologic according Survey', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls enter Only Yes or No', is_custom: 0 }
    ];
    const insertQ = db.prepare(`
      INSERT INTO questions (order_num, key, label, placeholder, type, required, options, note, is_custom)
      VALUES (@order_num, @key, @label, @placeholder, @type, @required, @options, @note, @is_custom)
    `);
    const insertManyQ = db.transaction((qs) => {
      for (const q of qs) insertQ.run(q);
    });
    insertManyQ(defaultQuestions);
    res.json({ success: true, message: 'Questions reset to default 24 successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// ADVOCATE QUESTIONS CRUD & MANAGEMENT
// ==========================================
app.get('/api/advocate-questions', (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM advocate_questions ORDER BY order_num ASC, id ASC').all();
    const formatted = rows.map((q) => {
      let options = null;
      if (q.options) {
        try {
          options = JSON.parse(q.options);
        } catch (e) {
          options = q.options.split(',').map((s) => s.trim()).filter(Boolean);
        }
      }
      return {
        ...q,
        required: Boolean(q.required),
        is_custom: Boolean(q.is_custom),
        has_remark: Boolean(q.has_remark),
        options
      };
    });
    res.json({ success: true, count: formatted.length, data: formatted });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/advocate-questions', (req, res) => {
  try {
    let { order_num, label, placeholder, type, options, required, note, key, has_remark } = req.body;
    if (!label || !label.trim()) {
      return res.status(400).json({ success: false, message: 'Question label / text is required' });
    }

    if (!order_num || isNaN(order_num)) {
      const maxOrder = db.prepare('SELECT MAX(order_num) as max_o FROM advocate_questions').get().max_o;
      order_num = (maxOrder || 0) + 1;
    } else {
      order_num = Number(order_num);
    }

    let optionsStr = null;
    if (options) {
      if (typeof options === 'string') {
        try {
          optionsStr = JSON.stringify(JSON.parse(options));
        } catch (e) {
          optionsStr = JSON.stringify(options.split(',').map((s) => s.trim()).filter(Boolean));
        }
      } else if (Array.isArray(options)) {
        optionsStr = JSON.stringify(options);
      }
    }

    if (!key || !key.trim()) {
      key = 'adv_custom_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    } else {
      key = key.trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
      const existingKey = db.prepare('SELECT id FROM advocate_questions WHERE key = ?').get(key);
      if (existingKey) {
        key = key + '_' + Date.now();
      }
    }

    const cleanLabel = (label || '').replace(/^\d+[\)\.\-]\s*/, '').trim();
    const numberedLabel = `${order_num}) ${cleanLabel}`;

    const insert = db.prepare(`
      INSERT INTO advocate_questions (order_num, key, label, placeholder, type, options, required, note, is_custom, has_remark)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);

    const result = insert.run(
      order_num,
      key,
      numberedLabel,
      placeholder ? placeholder.trim() : '',
      type || 'text',
      optionsStr,
      required ? 1 : 0,
      note ? note.trim() : '',
      has_remark ? 1 : 0
    );

    const created = db.prepare('SELECT * FROM advocate_questions WHERE id = ?').get(result.lastInsertRowid);
    res.json({
      success: true,
      message: 'Advocate question added successfully',
      data: {
        ...created,
        required: Boolean(created.required),
        is_custom: Boolean(created.is_custom),
        has_remark: Boolean(created.has_remark),
        options: optionsStr ? JSON.parse(optionsStr) : null
      }
    });
  } catch (err) {
    console.error('Error adding advocate question:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/advocate-questions/:id', (req, res) => {
  try {
    const id = req.params.id;
    const existing = db.prepare('SELECT * FROM advocate_questions WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Question not found' });
    }

    let { order_num, label, placeholder, type, options, required, note, has_remark } = req.body;
    order_num = order_num !== undefined && !isNaN(order_num) ? Number(order_num) : existing.order_num;
    let finalLabel = label ? label.trim() : existing.label;
    if (label) {
      const cleanLabel = label.replace(/^\d+[\)\.\-]\s*/, '').trim();
      finalLabel = `${order_num}) ${cleanLabel}`;
    }

    let optionsStr = existing.options;
    if (options !== undefined) {
      if (options === null) {
        optionsStr = null;
      } else if (typeof options === 'string') {
        try {
          optionsStr = JSON.stringify(JSON.parse(options));
        } catch (e) {
          optionsStr = JSON.stringify(options.split(',').map((s) => s.trim()).filter(Boolean));
        }
      } else if (Array.isArray(options)) {
        optionsStr = JSON.stringify(options);
      }
    }

    const newHasRemark = has_remark !== undefined ? (has_remark ? 1 : 0) : (existing.has_remark ? 1 : 0);

    const update = db.prepare(`
      UPDATE advocate_questions SET
        order_num = ?,
        label = ?,
        placeholder = ?,
        type = ?,
        options = ?,
        required = ?,
        note = ?,
        has_remark = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    update.run(
      order_num,
      finalLabel,
      placeholder !== undefined ? placeholder : existing.placeholder,
      type !== undefined ? type : existing.type,
      optionsStr,
      required !== undefined ? (required ? 1 : 0) : existing.required,
      note !== undefined ? note : existing.note,
      newHasRemark,
      id
    );

    const updated = db.prepare('SELECT * FROM advocate_questions WHERE id = ?').get(id);
    res.json({
      success: true,
      message: 'Advocate question updated successfully',
      data: {
        ...updated,
        required: Boolean(updated.required),
        is_custom: Boolean(updated.is_custom),
        has_remark: Boolean(updated.has_remark),
        options: optionsStr ? JSON.parse(optionsStr) : null
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/advocate-questions/:id', (req, res) => {
  try {
    const id = req.params.id;
    const result = db.prepare('DELETE FROM advocate_questions WHERE id = ?').run(id);
    if (result.changes === 0) {
      return res.status(404).json({ success: false, message: 'Question not found' });
    }
    res.json({ success: true, message: 'Advocate question deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/advocate-questions/reorder', (req, res) => {
  try {
    const { items } = req.body;
    if (!Array.isArray(items)) {
      return res.status(400).json({ success: false, message: 'Items array required' });
    }

    const updateStmt = db.prepare('UPDATE advocate_questions SET order_num = ?, label = COALESCE(?, label) WHERE id = ?');
    const updateMany = db.transaction((list) => {
      for (const item of list) {
        updateStmt.run(Number(item.order_num), item.label || null, item.id);
      }
    });
    updateMany(items);

    const updatedList = db.prepare('SELECT * FROM advocate_questions ORDER BY order_num ASC, id ASC').all();
    res.json({ success: true, message: 'Advocate questions reordered successfully', data: updatedList });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/advocate-questions/reset', (req, res) => {
  try {
    db.prepare('DELETE FROM advocate_questions').run();
    const defaultAdvQuestions = [
      { order_num: 1, key: 'advocate_reg_no', label: '1) Bar Council / Enrollment No.', placeholder: 'e.g. D/1234/2015', type: 'text', required: 1, options: null, note: 'Note:- Unique advocate enrollment / bar registration number.', is_custom: 0 },
      { order_num: 2, key: 'name', label: '2) Advocate Full Name', placeholder: 'e.g. Adv. Rajesh Sharma', type: 'text', required: 1, options: null, note: 'Note:- Enter full name of the advocate.', is_custom: 0 },
      { order_num: 3, key: 'contact_number', label: '3) Contact / WhatsApp Number', placeholder: 'e.g. +91 9876543210', type: 'text', required: 1, options: null, note: 'Note:- 10-digit mobile number.', is_custom: 0 },
      { order_num: 4, key: 'primary_court', label: '4) Primary Court of Practice', placeholder: 'Select primary court', type: 'choice_text', required: 1, options: JSON.stringify(['District Court', 'Sessions Court', 'High Court', 'Supreme Court', 'Magistrate Court (CMM / ACMM)', 'Special / NDPS Court', 'Other']), note: 'Note:- Main court where advocate practices regularly.', is_custom: 0 },
      { order_num: 5, key: 'practice_experience_years', label: '5) Years of Legal Practice', placeholder: 'e.g. 5, 10, 15', type: 'number', required: 1, options: null, note: 'Note:- Input numeric years of experience.', is_custom: 0 },
      { order_num: 6, key: 'case_specialization', label: '6) Legal Specialization', placeholder: 'Select legal specialization', type: 'multi-select', required: 1, options: JSON.stringify(['Criminal Defense', 'Bail Applications', 'NDPS Act (Narcotics)', 'POCSO & Women Safety', 'Cheating & Fraud (IPC 420)', 'Murder / Attempt (IPC 302/307)', 'Cyber Crime', 'Civil & Property', 'Constitutional / High Court Writs', 'Other']), note: 'Note:- Select one or more legal fields.', is_custom: 0 },
      { order_num: 7, key: 'regularly_handles_undertrial_cases', label: '7) Regularly handles Jail / Undertrial Prisoner Cases?', placeholder: 'Yes or No', type: 'yesno', required: 1, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls select Yes or No.', is_custom: 0 },
      { order_num: 8, key: 'provides_legal_aid_dlsa', label: '8) Empanelled with DLSA / Legal Aid?', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls select Yes or No.', is_custom: 0 },
      { order_num: 9, key: 'transparent_fee_structure', label: '9) Provides transparent upfront fee agreement to clients?', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls select Yes or No.', is_custom: 0 },
      { order_num: 10, key: 'average_case_duration', label: '10) Average duration to secure Bail / Trial relief', placeholder: 'e.g. 1 Month, 3 Months, 6 Months', type: 'text', required: 0, options: null, note: 'Note:- Approximate timeline.', is_custom: 0 },
      { order_num: 11, key: 'parivi_assistance_knowledge', label: '11) Knowledge of Prison Parivi & Document tracking process?', placeholder: 'Yes or No', type: 'yesno', required: 0, options: JSON.stringify(['Yes', 'No']), note: 'Note:- Pls select Yes or No.', is_custom: 0 },
      { order_num: 12, key: 'remarks', label: '12) Remarks / Suggestions for Jail Legal System', placeholder: 'Enter observations, suggestions, feedback...', type: 'textarea', required: 0, options: null, note: 'Note:- General observations.', is_custom: 0 }
    ];
    const insertAdvQ = db.prepare(`
      INSERT INTO advocate_questions (order_num, key, label, placeholder, type, required, options, note, is_custom)
      VALUES (@order_num, @key, @label, @placeholder, @type, @required, @options, @note, @is_custom)
    `);
    const insertManyAdvQ = db.transaction((qs) => {
      for (const q of qs) insertAdvQ.run(q);
    });
    insertManyAdvQ(defaultAdvQuestions);
    res.json({ success: true, message: 'Advocate questions reset to default successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// ADVOCATE SURVEY CRUD & EXPORT
// ==========================================

// Check Advocate Registration No. uniqueness
app.get('/api/advocate-survey/check-reg', (req, res) => {
  const regNo = (req.query.no || req.query.regNo || '').trim();
  const currentId = req.query.excludeId;

  if (!regNo) {
    return res.json({ exists: false, message: 'No Registration No provided' });
  }

  let query = 'SELECT id, advocate_reg_no, name FROM advocate_surveys WHERE LOWER(TRIM(advocate_reg_no)) = LOWER(TRIM(?))';
  let params = [regNo];

  if (currentId) {
    query += ' AND id != ?';
    params.push(currentId);
  }

  const existing = db.prepare(query).get(...params);
  if (existing) {
    return res.json({
      exists: true,
      message: `Advocate Reg No. "${regNo}" already exists in database (Advocate: ${existing.name})!`,
      survey: existing
    });
  }

  return res.json({ exists: false, message: 'Registration No. is available.' });
});

// List Advocate Surveys
app.get('/api/advocate-survey/list', (req, res) => {
  try {
    const search = (req.query.q || '').trim();
    let query = 'SELECT * FROM advocate_surveys';
    let params = [];

    if (search) {
      query += ` WHERE 
        advocate_reg_no LIKE ? OR 
        name LIKE ? OR 
        contact_number LIKE ? OR 
        primary_court LIKE ? OR
        case_specialization LIKE ? OR
        remarks LIKE ? OR
        custom_answers LIKE ?
      `;
      const p = `%${search}%`;
      params = [p, p, p, p, p, p, p];
    }

    query += ' ORDER BY id DESC';
    const rows = db.prepare(query).all(...params);
    const surveys = rows.map(formatAdvocateSurvey);
    res.json({ success: true, count: surveys.length, data: surveys });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Single Advocate Survey
app.get('/api/advocate-survey/:id', (req, res) => {
  try {
    const survey = db.prepare('SELECT * FROM advocate_surveys WHERE id = ?').get(req.params.id);
    if (!survey) {
      return res.status(404).json({ success: false, message: 'Advocate survey not found' });
    }
    res.json({ success: true, data: formatAdvocateSurvey(survey) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Add Advocate Survey
app.post('/api/advocate-survey/add', (req, res) => {
  try {
    const data = req.body;
    if (!data.name || !data.name.trim()) {
      return res.status(400).json({ success: false, message: 'Advocate Name is required!' });
    }

    if (data.advocate_reg_no && data.advocate_reg_no.trim()) {
      const existing = db.prepare('SELECT id FROM advocate_surveys WHERE LOWER(TRIM(advocate_reg_no)) = LOWER(TRIM(?))').get(data.advocate_reg_no.trim());
      if (existing) {
        return res.status(400).json({
          success: false,
          message: `Advocate Reg No. "${data.advocate_reg_no}" already exists in the database!`
        });
      }
    }

    const customJson = extractAdvocateCustomAnswers(data);

    const insert = db.prepare(`
      INSERT INTO advocate_surveys (
        advocate_reg_no, name, contact_number, office_address,
        primary_court, practice_experience_years, case_specialization,
        regularly_handles_undertrial_cases, provides_legal_aid_dlsa,
        transparent_fee_structure, average_case_duration,
        parivi_assistance_knowledge, remarks, custom_answers
      ) VALUES (
        @advocate_reg_no, @name, @contact_number, @office_address,
        @primary_court, @practice_experience_years, @case_specialization,
        @regularly_handles_undertrial_cases, @provides_legal_aid_dlsa,
        @transparent_fee_structure, @average_case_duration,
        @parivi_assistance_knowledge, @remarks, @custom_answers
      )
    `);

    const result = insert.run({
      advocate_reg_no: (data.advocate_reg_no || '').trim(),
      name: (data.name || '').trim(),
      contact_number: (data.contact_number || '').trim(),
      office_address: (data.office_address || '').trim(),
      primary_court: data.primary_court || '',
      practice_experience_years: Number(data.practice_experience_years) || 0,
      case_specialization: Array.isArray(data.case_specialization) ? data.case_specialization.join(', ') : (data.case_specialization || ''),
      regularly_handles_undertrial_cases: data.regularly_handles_undertrial_cases || '',
      provides_legal_aid_dlsa: data.provides_legal_aid_dlsa || '',
      transparent_fee_structure: data.transparent_fee_structure || '',
      average_case_duration: data.average_case_duration || '',
      parivi_assistance_knowledge: data.parivi_assistance_knowledge || '',
      remarks: data.remarks || '',
      custom_answers: customJson
    });

    const newRecord = db.prepare('SELECT * FROM advocate_surveys WHERE id = ?').get(result.lastInsertRowid);
    res.json({ success: true, message: 'Advocate survey saved successfully!', data: formatAdvocateSurvey(newRecord) });
  } catch (err) {
    console.error('Error adding advocate survey:', err);
    res.status(500).json({ success: false, message: err.message || 'Internal server error' });
  }
});

// Update Advocate Survey
app.put('/api/advocate-survey/:id', (req, res) => {
  try {
    const id = req.params.id;
    const data = req.body;

    const existing = db.prepare('SELECT * FROM advocate_surveys WHERE id = ?').get(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Advocate survey not found' });
    }

    if (data.advocate_reg_no && data.advocate_reg_no.trim()) {
      const duplicate = db.prepare('SELECT id FROM advocate_surveys WHERE LOWER(TRIM(advocate_reg_no)) = LOWER(TRIM(?)) AND id != ?').get(data.advocate_reg_no.trim(), id);
      if (duplicate) {
        return res.status(400).json({ success: false, message: `Advocate Reg No. "${data.advocate_reg_no}" already exists in another record!` });
      }
    }

    let existingCustom = {};
    if (existing.custom_answers) {
      try { existingCustom = JSON.parse(existing.custom_answers); } catch (e) {}
    }
    const customJson = extractAdvocateCustomAnswers(data, existingCustom);

    const update = db.prepare(`
      UPDATE advocate_surveys SET
        advocate_reg_no = @advocate_reg_no,
        name = @name,
        contact_number = @contact_number,
        office_address = @office_address,
        primary_court = @primary_court,
        practice_experience_years = @practice_experience_years,
        case_specialization = @case_specialization,
        regularly_handles_undertrial_cases = @regularly_handles_undertrial_cases,
        provides_legal_aid_dlsa = @provides_legal_aid_dlsa,
        transparent_fee_structure = @transparent_fee_structure,
        average_case_duration = @average_case_duration,
        parivi_assistance_knowledge = @parivi_assistance_knowledge,
        remarks = @remarks,
        custom_answers = @custom_answers,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = @id
    `);

    update.run({
      id,
      advocate_reg_no: (data.advocate_reg_no || '').trim(),
      name: (data.name || '').trim(),
      contact_number: (data.contact_number || '').trim(),
      office_address: (data.office_address || '').trim(),
      primary_court: data.primary_court || '',
      practice_experience_years: Number(data.practice_experience_years) || 0,
      case_specialization: Array.isArray(data.case_specialization) ? data.case_specialization.join(', ') : (data.case_specialization || ''),
      regularly_handles_undertrial_cases: data.regularly_handles_undertrial_cases || '',
      provides_legal_aid_dlsa: data.provides_legal_aid_dlsa || '',
      transparent_fee_structure: data.transparent_fee_structure || '',
      average_case_duration: data.average_case_duration || '',
      parivi_assistance_knowledge: data.parivi_assistance_knowledge || '',
      remarks: data.remarks || '',
      custom_answers: customJson
    });

    const updatedRecord = db.prepare('SELECT * FROM advocate_surveys WHERE id = ?').get(id);
    res.json({ success: true, message: 'Advocate survey updated successfully!', data: formatAdvocateSurvey(updatedRecord) });
  } catch (err) {
    console.error('Error updating advocate survey:', err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Delete Advocate Survey
app.delete('/api/advocate-survey/:id', (req, res) => {
  try {
    const result = db.prepare('DELETE FROM advocate_surveys WHERE id = ?').run(req.params.id);
    if (result.changes === 0) {
      return res.status(404).json({ success: false, message: 'Advocate survey record not found' });
    }
    res.json({ success: true, message: 'Advocate survey record deleted successfully!' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Export Advocate Survey Excel
app.get('/api/advocate-survey/export/excel', (req, res) => {
  try {
    const search = (req.query.q || '').trim();
    let query = 'SELECT * FROM advocate_surveys';
    let params = [];

    if (search) {
      query += ` WHERE advocate_reg_no LIKE ? OR name LIKE ? OR contact_number LIKE ? OR primary_court LIKE ?`;
      const p = `%${search}%`;
      params = [p, p, p, p];
    }
    query += ' ORDER BY id ASC';

    const records = db.prepare(query).all(...params).map(formatAdvocateSurvey);
    const questions = db.prepare('SELECT * FROM advocate_questions ORDER BY order_num ASC, id ASC').all();

    const excelRows = records.map((r, index) => {
      const row = { 'S.No': index + 1 };
      questions.forEach((q, idx) => {
        const cleanLabel = (q.label || '').replace(/^\d+[\)\.\-]\s*/, '').trim();
        const header = `${q.order_num ?? idx + 1}) ${cleanLabel}`;
        let val = r[q.key];
        if (val === undefined || val === null || val === '') {
          if (r.custom_answers) {
            try {
              const ca = JSON.parse(r.custom_answers);
              if (ca[q.key] !== undefined && ca[q.key] !== null) val = ca[q.key];
            } catch (e) {}
          }
        }
        if (val === undefined || val === null) val = '';
        if (Array.isArray(val)) val = val.join(', ');
        row[header] = val;
      });
      row['Survey Date & Time'] = r.created_at || '';
      return row;
    });

    const worksheet = XLSX.utils.json_to_sheet(excelRows);

    const colWidths = [{ wch: 6 }];
    questions.forEach((q, idx) => {
      const cleanLabel = (q.label || '').replace(/^\d+[\)\.\-]\s*/, '').trim();
      const header = `${q.order_num ?? idx + 1}) ${cleanLabel}`;
      colWidths.push({ wch: Math.min(Math.max(header.length + 4, 18), 45) });
    });
    colWidths.push({ wch: 22 });
    worksheet['!cols'] = colWidths;

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Advocate Survey Data');

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="Advocate_Survey_Report_${Date.now()}.xlsx"`);
    res.send(buffer);
  } catch (err) {
    console.error('Error exporting advocate excel:', err);
    res.status(500).json({ success: false, message: 'Failed to export advocate survey report.' });
  }
});

// ==========================================
// Web Review Module APIs
// ==========================================
app.get('/api/web-review/urls', (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM web_review_urls ORDER BY id DESC').all();
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/web-review/urls', (req, res) => {
  try {
    const { name, url: websiteUrl } = req.body;
    const cleanName = String(name || '').trim();
    const cleanUrl = String(websiteUrl || '').trim();
    if (!cleanName || !cleanUrl) {
      return res.status(400).json({ success: false, message: 'Website name and URL are required' });
    }
    const info = db.prepare('INSERT INTO web_review_urls (name, url) VALUES (?, ?)').run(cleanName, cleanUrl);
    const created = db.prepare('SELECT * FROM web_review_urls WHERE id = ?').get(info.lastInsertRowid);
    res.json({ success: true, message: 'URL added successfully', data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/web-review/urls/:id', (req, res) => {
  try {
    const { name, url: websiteUrl } = req.body;
    const cleanName = String(name || '').trim();
    const cleanUrl = String(websiteUrl || '').trim();
    db.prepare('UPDATE web_review_urls SET name = ?, url = ? WHERE id = ?').run(cleanName, cleanUrl, req.params.id);
    res.json({ success: true, message: 'URL updated successfully', data: { id: Number(req.params.id), name: cleanName, url: cleanUrl } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/web-review/urls/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM web_review_urls WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'URL deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/web-review/list', (req, res) => {
  try {
    const q = req.query.q;
    let rows;
    if (q && q.trim()) {
      const term = `%${q.trim()}%`;
      rows = db.prepare('SELECT * FROM web_reviews WHERE website_name LIKE ? OR url LIKE ? OR reviews LIKE ? ORDER BY id DESC').all(term, term, term);
    } else {
      rows = db.prepare('SELECT * FROM web_reviews ORDER BY id DESC').all();
    }
    const data = rows.map((r) => {
      let parsed = [];
      try { parsed = JSON.parse(r.reviews); } catch (e) { parsed = [r.reviews]; }
      return { ...r, reviews: parsed };
    });
    res.json({ success: true, count: data.length, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/web-review/add', (req, res) => {
  try {
    const { url_id, website_name, url: websiteUrl, reviews } = req.body;
    const cleanName = String(website_name || '').trim();
    const cleanUrl = String(websiteUrl || '').trim();
    let reviewsArray = Array.isArray(reviews) ? reviews : [reviews];
    reviewsArray = reviewsArray.map((r) => String(r || '').trim()).filter(Boolean);
    if (!cleanName || reviewsArray.length === 0) {
      return res.status(400).json({ success: false, message: 'Website name and at least one review are required' });
    }
    const info = db.prepare('INSERT INTO web_reviews (url_id, website_name, url, reviews) VALUES (?, ?, ?, ?)').run(url_id || null, cleanName, cleanUrl, JSON.stringify(reviewsArray));
    const created = db.prepare('SELECT * FROM web_reviews WHERE id = ?').get(info.lastInsertRowid);
    res.json({ success: true, message: 'Web Review recorded successfully', data: { ...created, reviews: reviewsArray } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/web-review/:id', (req, res) => {
  try {
    const { website_name, url: websiteUrl, reviews } = req.body;
    const cleanName = String(website_name || '').trim();
    const cleanUrl = String(websiteUrl || '').trim();
    let reviewsArray = Array.isArray(reviews) ? reviews : [reviews];
    reviewsArray = reviewsArray.map((r) => String(r || '').trim()).filter(Boolean);
    db.prepare('UPDATE web_reviews SET website_name = ?, url = ?, reviews = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cleanName, cleanUrl, JSON.stringify(reviewsArray), req.params.id);
    res.json({ success: true, message: 'Review updated successfully', data: { id: Number(req.params.id), website_name: cleanName, url: cleanUrl, reviews: reviewsArray } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/web-review/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM web_reviews WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Review deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// Raasta Function Module APIs
// ==========================================
app.get('/api/raasta/portals', (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM raasta_portals ORDER BY name ASC').all();
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/raasta/portals', (req, res) => {
  try {
    const cleanName = String(req.body.name || '').trim();
    if (!cleanName) return res.status(400).json({ success: false, message: 'Portal name is required' });
    db.prepare('INSERT OR IGNORE INTO raasta_portals (name) VALUES (?)').run(cleanName);
    const created = db.prepare('SELECT * FROM raasta_portals WHERE name = ?').get(cleanName);
    res.json({ success: true, message: 'Portal added successfully', data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/raasta/portals/:id', (req, res) => {
  try {
    const cleanName = String(req.body.name || '').trim();
    db.prepare('UPDATE raasta_portals SET name = ? WHERE id = ?').run(cleanName, req.params.id);
    res.json({ success: true, message: 'Portal updated successfully', data: { id: Number(req.params.id), name: cleanName } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/raasta/portals/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM raasta_portals WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Portal deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/raasta/list', (req, res) => {
  try {
    const { q, portal } = req.query;
    let query = 'SELECT * FROM raasta_functions WHERE 1=1';
    const params = [];
    if (portal && portal.trim()) {
      query += ' AND portal_name = ?';
      params.push(portal.trim());
    }
    if (q && q.trim()) {
      query += ' AND (portal_name LIKE ? OR function_name LIKE ? OR details LIKE ?)';
      const term = `%${q.trim()}%`;
      params.push(term, term, term);
    }
    query += ' ORDER BY id DESC';
    const rows = db.prepare(query).all(...params);
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/raasta/add', (req, res) => {
  try {
    const { portal_name, function_name, details } = req.body;
    const cleanPortal = String(portal_name || '').trim();
    const cleanFunc = String(function_name || '').trim();
    const cleanDetails = String(details || '').trim();
    if (!cleanPortal || !cleanFunc) {
      return res.status(400).json({ success: false, message: 'Portal name and Function name are required' });
    }
    const info = db.prepare('INSERT INTO raasta_functions (portal_name, function_name, details) VALUES (?, ?, ?)').run(cleanPortal, cleanFunc, cleanDetails);
    const created = db.prepare('SELECT * FROM raasta_functions WHERE id = ?').get(info.lastInsertRowid);
    res.json({ success: true, message: 'Function added successfully', data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/raasta/:id', (req, res) => {
  try {
    const { portal_name, function_name, details } = req.body;
    const cleanPortal = String(portal_name || '').trim();
    const cleanFunc = String(function_name || '').trim();
    const cleanDetails = String(details || '').trim();
    db.prepare('UPDATE raasta_functions SET portal_name = ?, function_name = ?, details = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cleanPortal, cleanFunc, cleanDetails, req.params.id);
    res.json({ success: true, message: 'Function updated successfully', data: { id: Number(req.params.id), portal_name: cleanPortal, function_name: cleanFunc, details: cleanDetails } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/raasta/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM raasta_functions WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Function deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================
// Work Role Module APIs
// ==========================================
app.get('/api/work-roles/roles', (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM work_roles ORDER BY name ASC').all();
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/work-roles/roles', (req, res) => {
  try {
    const cleanName = String(req.body.name || '').trim();
    if (!cleanName) return res.status(400).json({ success: false, message: 'Role name is required' });
    db.prepare('INSERT OR IGNORE INTO work_roles (name) VALUES (?)').run(cleanName);
    const created = db.prepare('SELECT * FROM work_roles WHERE name = ?').get(cleanName);
    res.json({ success: true, message: 'Role added successfully', data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/work-roles/roles/:id', (req, res) => {
  try {
    const cleanName = String(req.body.name || '').trim();
    db.prepare('UPDATE work_roles SET name = ? WHERE id = ?').run(cleanName, req.params.id);
    res.json({ success: true, message: 'Role updated successfully', data: { id: Number(req.params.id), name: cleanName } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/work-roles/roles/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM work_roles WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Role deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/work-roles/list', (req, res) => {
  try {
    const { q, role } = req.query;
    let query = 'SELECT * FROM work_role_entries WHERE 1=1';
    const params = [];
    if (role && role.trim()) {
      query += ' AND role_name = ?';
      params.push(role.trim());
    }
    if (q && q.trim()) {
      query += ' AND (role_name LIKE ? OR work_name LIKE ?)';
      const term = `%${q.trim()}%`;
      params.push(term, term);
    }
    query += ' ORDER BY id DESC';
    const rows = db.prepare(query).all(...params);
    res.json({ success: true, count: rows.length, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/work-roles/add', (req, res) => {
  try {
    const { role_name, work_name } = req.body;
    const cleanRole = String(role_name || '').trim();
    const cleanWork = String(work_name || '').trim();
    if (!cleanRole || !cleanWork) {
      return res.status(400).json({ success: false, message: 'Role name and Work name are required' });
    }
    const info = db.prepare('INSERT INTO work_role_entries (role_name, work_name) VALUES (?, ?)').run(cleanRole, cleanWork);
    const created = db.prepare('SELECT * FROM work_role_entries WHERE id = ?').get(info.lastInsertRowid);
    res.json({ success: true, message: 'Work entry added successfully', data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/work-roles/:id', (req, res) => {
  try {
    const { role_name, work_name } = req.body;
    const cleanRole = String(role_name || '').trim();
    const cleanWork = String(work_name || '').trim();
    db.prepare('UPDATE work_role_entries SET role_name = ?, work_name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(cleanRole, cleanWork, req.params.id);
    res.json({ success: true, message: 'Work entry updated successfully', data: { id: Number(req.params.id), role_name: cleanRole, work_name: cleanWork } });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/work-roles/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM work_role_entries WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Work entry deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================================
// NEW PRISONER SURVEY MODULE ENDPOINTS (/api/new-survey / /api/new-prisoner)
// ==========================================================

// Check UT/CT uniqueness
app.get(['/api/new-survey/check-utct', '/api/new-prisoner/check-utct'], (req, res) => {
  try {
    const utctNo = (req.query.no || req.query.utctNo || '').trim();
    const existing = db.prepare('SELECT id, utct_no, name FROM new_prisoner_surveys WHERE LOWER(TRIM(utct_no)) = LOWER(TRIM(?))').get(utctNo);
    res.json({
      exists: !!existing,
      message: existing ? `UT/CT No. "${utctNo}" already exists in New Prisoner records!` : 'Available',
      survey: existing || null
    });
  } catch (err) {
    res.status(500).json({ exists: false, error: err.message });
  }
});

// List New Prisoner Surveys
app.get(['/api/new-survey/list', '/api/new-prisoner/list'], (req, res) => {
  try {
    const { q } = req.query;
    let rows;
    if (q) {
      const p = `%${q}%`;
      rows = db.prepare('SELECT * FROM new_prisoner_surveys WHERE utct_no LIKE ? OR name LIKE ? OR case_type LIKE ? ORDER BY id DESC').all(p, p, p);
    } else {
      rows = db.prepare('SELECT * FROM new_prisoner_surveys ORDER BY id DESC').all();
    }
    const formatted = rows.map(formatSurvey);
    res.json({ success: true, count: formatted.length, data: formatted });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Get single New Prisoner Survey
app.get(['/api/new-survey/:id', '/api/new-prisoner/:id'], (req, res) => {
  try {
    const row = db.prepare('SELECT * FROM new_prisoner_surveys WHERE id = ?').get(req.params.id);
    if (!row) return res.status(404).json({ success: false, message: 'Survey record not found' });
    res.json({ success: true, data: formatSurvey(row) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Add New Prisoner Survey
app.post(['/api/new-survey/add', '/api/new-prisoner/add'], (req, res) => {
  try {
    const d = req.body;
    let utctNo = String(d.utct_no || '').trim();
    let prisonerName = String(d.name || '').trim();

    if (!utctNo && d && typeof d === 'object') {
      for (const [k, v] of Object.entries(d)) {
        if (v && typeof v === 'string' && !['id', 'created_at', 'updated_at', 'custom_answers'].includes(k)) {
          utctNo = v.trim();
          break;
        }
      }
    }
    if (!prisonerName && d && typeof d === 'object') {
      let foundUtct = false;
      for (const [k, v] of Object.entries(d)) {
        if (v && typeof v === 'string' && !['id', 'created_at', 'updated_at', 'custom_answers'].includes(k)) {
          if (!foundUtct && v.trim() === utctNo) {
            foundUtct = true;
            continue;
          }
          prisonerName = v.trim();
          break;
        }
      }
    }
    if (!utctNo) {
      return res.status(400).json({ success: false, message: 'UT/CT Number is required' });
    }
    if (!prisonerName) prisonerName = 'Prisoner';

    const existing = db.prepare('SELECT id FROM new_prisoner_surveys WHERE LOWER(TRIM(utct_no)) = LOWER(TRIM(?))').get(utctNo);
    if (existing) {
      return res.status(400).json({ success: false, message: `UT/CT No. "${utctNo}" already exists in New Prisoner records!` });
    }

    const customJson = extractCustomAnswers(d);
    const advDetailsJson = typeof d.advocates_details === 'string' ? d.advocates_details : JSON.stringify(d.advocates_details || []);

    const stmt = db.prepare(`
      INSERT INTO new_prisoner_surveys (
        utct_no, name, case_type, total_cases, case_duration,
        total_advocates_hired, times_in_jail, advocate_name_number,
        advocates_details,
        known_unknown_advocate, high_court_advocate, advocate_payment_advance,
        first_advocate_by_io, know_case_process, lawyer_collects_details_evidence,
        know_fees_reasonable, complete_fees_total_initially,
        work_transparency_tracking, know_legal_step_correct,
        case_prolonged_expensive, pairvi_knowledge_reason,
        court_docs_fees_timing, know_trustworthy_platform,
        priority_money_vs_release, prisoner_psychologic_survey,
        custom_answers
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const info = stmt.run(
      utctNo, prisonerName, Array.isArray(d.case_type) ? d.case_type.join(', ') : (d.case_type || ''),
      Number(d.total_cases) || 0, d.case_duration || '', Number(d.total_advocates_hired) || 0,
      Number(d.times_in_jail) || 0, d.advocate_name_number || '', advDetailsJson,
      d.known_unknown_advocate || '', d.high_court_advocate || '', d.advocate_payment_advance || '',
      d.first_advocate_by_io || '', d.know_case_process || '', d.lawyer_collects_details_evidence || '',
      d.know_fees_reasonable || '', d.complete_fees_total_initially || '', d.work_transparency_tracking || '',
      d.know_legal_step_correct || '', d.case_prolonged_expensive || '', d.pairvi_knowledge_reason || '',
      d.court_docs_fees_timing || '', d.know_trustworthy_platform || '', d.priority_money_vs_release || '',
      d.prisoner_psychologic_survey || '', customJson
    );

    const created = db.prepare('SELECT * FROM new_prisoner_surveys WHERE id = ?').get(info.lastInsertRowid);
    res.json({ success: true, message: 'New Prisoner record saved successfully', data: formatSurvey(created) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Update New Prisoner Survey
app.put(['/api/new-survey/:id', '/api/new-prisoner/:id'], (req, res) => {
  try {
    const id = req.params.id;
    const d = req.body;
    const existing = db.prepare('SELECT * FROM new_prisoner_surveys WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Survey record not found' });

    let existingCustom = {};
    if (existing.custom_answers) {
      try { existingCustom = JSON.parse(existing.custom_answers); } catch (e) {}
    }
    const customJson = extractCustomAnswers(d, existingCustom);
    const advDetailsJson = typeof d.advocates_details === 'string' ? d.advocates_details : JSON.stringify(d.advocates_details || []);

    db.prepare(`
      UPDATE new_prisoner_surveys SET
        utct_no = ?, name = ?, case_type = ?, total_cases = ?, case_duration = ?,
        total_advocates_hired = ?, times_in_jail = ?, advocate_name_number = ?,
        advocates_details = ?,
        known_unknown_advocate = ?, high_court_advocate = ?, advocate_payment_advance = ?,
        first_advocate_by_io = ?, know_case_process = ?, lawyer_collects_details_evidence = ?,
        know_fees_reasonable = ?, complete_fees_total_initially = ?,
        work_transparency_tracking = ?, know_legal_step_correct = ?,
        case_prolonged_expensive = ?, pairvi_knowledge_reason = ?,
        court_docs_fees_timing = ?, know_trustworthy_platform = ?,
        priority_money_vs_release = ?, prisoner_psychologic_survey = ?,
        custom_answers = ?,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      d.utct_no, d.name, Array.isArray(d.case_type) ? d.case_type.join(', ') : (d.case_type || ''),
      Number(d.total_cases) || 0, d.case_duration || '', Number(d.total_advocates_hired) || 0,
      Number(d.times_in_jail) || 0, d.advocate_name_number || '', advDetailsJson,
      d.known_unknown_advocate || '', d.high_court_advocate || '', d.advocate_payment_advance || '',
      d.first_advocate_by_io || '', d.know_case_process || '', d.lawyer_collects_details_evidence || '',
      d.know_fees_reasonable || '', d.complete_fees_total_initially || '', d.work_transparency_tracking || '',
      d.know_legal_step_correct || '', d.case_prolonged_expensive || '', d.pairvi_knowledge_reason || '',
      d.court_docs_fees_timing || '', d.know_trustworthy_platform || '', d.priority_money_vs_release || '',
      d.prisoner_psychologic_survey || '', customJson,
      id
    );

    const updated = db.prepare('SELECT * FROM new_prisoner_surveys WHERE id = ?').get(id);
    res.json({ success: true, message: 'Survey updated successfully', data: formatSurvey(updated) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Delete New Prisoner Survey
app.delete(['/api/new-survey/:id', '/api/new-prisoner/:id'], (req, res) => {
  try {
    db.prepare('DELETE FROM new_prisoner_surveys WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Survey record deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================================
// NEW PRISONER QUESTIONS ENDPOINTS (/api/new-prisoner-questions / /api/new-questions)
// ==========================================================

// Get all New Prisoner questions
app.get(['/api/new-prisoner-questions', '/api/new-questions'], (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM new_prisoner_questions ORDER BY order_num ASC, id ASC').all();
    const data = rows.map((q) => {
      let options = null;
      if (q.options) {
        try { options = JSON.parse(q.options); } catch (e) { options = q.options.split(','); }
      }
      return {
        ...q,
        required: Boolean(q.required),
        is_custom: Boolean(q.is_custom),
        has_remark: Boolean(q.has_remark),
        options
      };
    });
    res.json({ success: true, count: data.length, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Add new question to New Prisoner
app.post(['/api/new-prisoner-questions', '/api/new-questions'], (req, res) => {
  try {
    const body = req.body;
    if (!body.label || !body.label.trim()) {
      return res.status(400).json({ success: false, message: 'Question label is required' });
    }
    const maxOrder = db.prepare('SELECT MAX(order_num) as m FROM new_prisoner_questions').get()?.m || 0;
    const orderNum = (body.order_num !== undefined && !isNaN(body.order_num)) ? Number(body.order_num) : (maxOrder + 1);
    const key = body.key || `custom_${Date.now()}`;
    let optionsStr = null;
    if (body.options) {
      optionsStr = Array.isArray(body.options) ? JSON.stringify(body.options) : JSON.stringify(String(body.options).split(',').map((s) => s.trim()).filter(Boolean));
    }
    const hasRemark = body.has_remark ? 1 : 0;

    const info = db.prepare(`
      INSERT INTO new_prisoner_questions (order_num, key, label, placeholder, type, options, required, note, is_custom, has_remark)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(orderNum, key, body.label.trim(), body.placeholder || '', body.type || 'text', optionsStr, body.required ? 1 : 0, body.note || '', hasRemark);

    const created = db.prepare('SELECT * FROM new_prisoner_questions WHERE id = ?').get(info.lastInsertRowid);
    let options = null;
    if (created?.options) {
      try { options = JSON.parse(created.options); } catch (e) { options = created.options.split(','); }
    }
    res.json({
      success: true,
      message: 'Question added successfully',
      data: {
        ...created,
        required: Boolean(created?.required),
        is_custom: true,
        has_remark: Boolean(created?.has_remark),
        options
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Update New Prisoner question
app.put(['/api/new-prisoner-questions/:id', '/api/new-questions/:id'], (req, res) => {
  try {
    const id = req.params.id;
    const body = req.body;
    const existing = db.prepare('SELECT * FROM new_prisoner_questions WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ success: false, message: 'Question not found' });

    let optionsStr = existing.options;
    if (body.options !== undefined) {
      optionsStr = Array.isArray(body.options) ? JSON.stringify(body.options) : JSON.stringify(String(body.options).split(',').map((s) => s.trim()).filter(Boolean));
    }

    const orderNum = (body.order_num !== undefined && !isNaN(body.order_num)) ? Number(body.order_num) : existing.order_num;
    const label = body.label !== undefined ? body.label.trim() : existing.label;
    const placeholder = body.placeholder !== undefined ? body.placeholder : existing.placeholder;
    const type = body.type !== undefined ? body.type : existing.type;
    const required = body.required !== undefined ? (body.required ? 1 : 0) : existing.required;
    const note = body.note !== undefined ? body.note : existing.note;
    const hasRemark = body.has_remark !== undefined ? (body.has_remark ? 1 : 0) : existing.has_remark;

    db.prepare(`
      UPDATE new_prisoner_questions SET
        order_num = ?, label = ?, placeholder = ?, type = ?, options = ?,
        required = ?, note = ?, has_remark = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(orderNum, label, placeholder, type, optionsStr, required, note, hasRemark, id);

    const updated = db.prepare('SELECT * FROM new_prisoner_questions WHERE id = ?').get(id);
    let options = null;
    if (updated?.options) {
      try { options = JSON.parse(updated.options); } catch (e) { options = updated.options.split(','); }
    }
    res.json({
      success: true,
      message: 'Question updated successfully',
      data: {
        ...updated,
        required: Boolean(updated?.required),
        is_custom: Boolean(updated?.is_custom),
        has_remark: Boolean(updated?.has_remark),
        options
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Delete New Prisoner question
app.delete(['/api/new-prisoner-questions/:id', '/api/new-questions/:id'], (req, res) => {
  try {
    const id = req.params.id;
    const qRecord = db.prepare('SELECT order_num, key FROM new_prisoner_questions WHERE id = ?').get(id);
    if (qRecord && (Number(qRecord.order_num) <= 3 || ['utct_no', 'name', 'case_type'].includes(qRecord.key))) {
      return res.status(400).json({
        success: false,
        message: 'Question #1 (UT/CT No), #2 (Name), and #3 (Case Type) are permanent core questions and cannot be deleted.'
      });
    }
    db.prepare('DELETE FROM new_prisoner_questions WHERE id = ?').run(id);
    res.json({ success: true, message: 'Question deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Reorder New Prisoner questions
app.post(['/api/new-prisoner-questions/reorder', '/api/new-questions/reorder'], (req, res) => {
  try {
    const { items } = req.body;
    if (Array.isArray(items)) {
      const updateStmt = db.prepare('UPDATE new_prisoner_questions SET order_num = ?, label = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?');
      const transaction = db.transaction((rows) => {
        for (const item of rows) {
          if (item.id && item.order_num !== undefined) {
            const cleanLabel = (item.label || '').replace(/^\d+[\)\.\-]\s*/, '').trim();
            const formattedLabel = `${item.order_num}) ${cleanLabel}`;
            updateStmt.run(Number(item.order_num), formattedLabel, item.id);
          }
        }
      });
      transaction(items);
    }
    res.json({ success: true, message: 'Questions reordered successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Reset New Prisoner questions to defaults from questions
app.post(['/api/new-prisoner-questions/reset', '/api/new-questions/reset'], (req, res) => {
  try {
    db.prepare('DELETE FROM new_prisoner_questions').run();
    db.prepare(`
      INSERT INTO new_prisoner_questions (order_num, key, label, placeholder, type, options, required, note, has_remark, is_custom)
      SELECT order_num, key, label, placeholder, type, options, required, note, has_remark, is_custom FROM questions
    `).run();
    res.json({ success: true, message: 'New Prisoner questions reset to default' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================================
// DOC STORE MODULE ENDPOINTS (Local / Cloudflare R2 Mock)
// ==========================================================

const fs = require('fs');
const path = require('path');
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Status check
app.get('/api/docs/status', (req, res) => {
  res.json({
    success: true,
    r2_connected: true,
    storage_mode: 'Local Storage & Cloudflare R2 Ready',
    bucket_name: 'survey-doc-store'
  });
});

// List files and folders
app.get('/api/docs/list', (req, res) => {
  try {
    const folder = req.query.folder || '/';
    const q = req.query.q || '';
    const cleanFolder = folder.startsWith('/') ? (folder.endsWith('/') ? folder : `${folder}/`) : `/${folder}/`;

    // Auto-heal legacy records where file_name mistakenly had directory path
    try {
      const badFiles = db.prepare("SELECT id, file_name, folder_path FROM doc_store_files WHERE file_name LIKE '%/%'").all();
      for (const bad of badFiles) {
        const lastSlash = bad.file_name.lastIndexOf('/');
        const subDir = bad.file_name.slice(0, lastSlash + 1);
        const cleanName = bad.file_name.slice(lastSlash + 1);
        const newFolder = bad.folder_path === '/' ? `/${subDir}` : `${bad.folder_path}${subDir}`;
        const keepKey = `${newFolder.replace(/^\/|\/$/g, '')}/.keep`;
        db.prepare("UPDATE doc_store_files SET file_name = ?, folder_path = ? WHERE id = ?").run(cleanName, newFolder, bad.id);
        db.prepare("INSERT OR IGNORE INTO doc_store_files (file_name, file_key, folder_path, file_size, content_type, storage_type, uploaded_by) VALUES ('.keep', ?, ?, 0, 'application/x-directory', 'R2', 'meet')").run(keepKey, newFolder);
      }
    } catch (healErr) {
      console.warn('Auto-heal error:', healErr);
    }

    let filesQuery = 'SELECT * FROM doc_store_files WHERE 1=1';
    const params = [];

    if (q && q.trim()) {
      filesQuery += ' AND (file_name LIKE ? OR folder_path LIKE ?)';
      const term = `%${q.trim()}%`;
      params.push(term, term);
    } else {
      filesQuery += ' AND folder_path = ?';
      params.push(cleanFolder);
    }
    filesQuery += ' ORDER BY id DESC';

    const files = db.prepare(filesQuery).all(...params).filter(f => f.file_name !== '.keep');

    const allPaths = db.prepare('SELECT DISTINCT folder_path FROM doc_store_files WHERE folder_path != ?').all(cleanFolder);
    const subfoldersSet = new Set();
    for (const row of allPaths) {
      const p = row.folder_path || '/';
      if (p.startsWith(cleanFolder) && p !== cleanFolder) {
        const remainder = p.slice(cleanFolder.length);
        const sub = remainder.split('/')[0];
        if (sub) {
          subfoldersSet.add(`${cleanFolder}${sub}/`);
        }
      }
    }

    const statsRow = db.prepare("SELECT COUNT(*) as total_files, COALESCE(SUM(file_size), 0) as total_size FROM doc_store_files WHERE file_name != '.keep'").get();
    const folderCountRow = db.prepare('SELECT COUNT(DISTINCT folder_path) as total_folders FROM doc_store_files').get();

    res.json({
      success: true,
      current_folder: cleanFolder,
      folders: Array.from(subfoldersSet),
      files,
      stats: {
        total_files: statsRow?.total_files || 0,
        total_size_bytes: statsRow?.total_size || 0,
        total_folders: folderCountRow?.total_folders || 1,
        r2_active: true
      }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Upload file or folder
app.post('/api/docs/upload', (req, res) => {
  try {
    const { file_name, file_data_base64, folder_path, content_type, files: multiFiles } = req.body;
    const uploadedList = [];

    const fileItems = Array.isArray(multiFiles) ? multiFiles : [{ file_name, file_data_base64, folder_path, content_type }];

    for (const item of fileItems) {
      if (!item || !item.file_name) continue;
      const targetFolder = (item.folder_path || folder_path || '/').trim();
      const cleanFolder = targetFolder.startsWith('/') ? (targetFolder.endsWith('/') ? targetFolder : `${targetFolder}/`) : `/${targetFolder}/`;
      const safeFolderPrefix = cleanFolder.replace(/^\/|\/$/g, '');
      const fileKey = safeFolderPrefix ? `${safeFolderPrefix}/${Date.now()}_${item.file_name}` : `root/${Date.now()}_${item.file_name}`;

      let fileSize = 0;
      if (item.file_data_base64) {
        const buffer = Buffer.from(item.file_data_base64, 'base64');
        fileSize = buffer.length;
        const localFilePath = path.join(uploadsDir, `${Date.now()}_${item.file_name.replace(/[^a-zA-Z0-9_\-\.]/g, '_')}`);
        try { fs.writeFileSync(localFilePath, buffer); } catch (e) {}
      }

      db.prepare(`
        INSERT INTO doc_store_files (file_name, file_key, folder_path, file_size, content_type, storage_type, uploaded_by)
        VALUES (?, ?, ?, ?, ?, 'R2', 'meet')
      `).run(item.file_name, fileKey, cleanFolder, fileSize, item.content_type || 'application/octet-stream');

      uploadedList.push({ file_name: item.file_name, file_key: fileKey, folder_path: cleanFolder, file_size: fileSize });
    }

    res.json({
      success: true,
      message: `${uploadedList.length} file(s) uploaded successfully`,
      uploaded: uploadedList
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Download / Preview
app.get('/api/docs/file/:key(*)', (req, res) => {
  try {
    const fileKey = req.params.key;
    const record = db.prepare('SELECT * FROM doc_store_files WHERE file_key = ? OR id = ?').get(fileKey, fileKey);
    if (!record) return res.status(404).json({ success: false, message: 'File not found' });
    res.json({ success: true, data: record });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Toggle single file checkbox
app.put('/api/docs/file/check', (req, res) => {
  try {
    const { file_key, is_checked } = req.body || {};
    const checkedVal = is_checked ? 1 : 0;
    db.prepare('UPDATE doc_store_files SET is_checked = ? WHERE file_key = ? OR id = ?').run(checkedVal, file_key, file_key);
    res.json({ success: true, is_checked: checkedVal });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Bulk toggle file checkboxes
app.put('/api/docs/files/check-bulk', (req, res) => {
  try {
    const { file_keys, is_checked } = req.body || {};
    const checkedVal = is_checked ? 1 : 0;
    const keys = Array.isArray(file_keys) ? file_keys.filter(Boolean) : [];
    const stmt = db.prepare('UPDATE doc_store_files SET is_checked = ? WHERE file_key = ?');
    for (const fk of keys) stmt.run(checkedVal, fk);
    res.json({ success: true, is_checked: checkedVal, count: keys.length });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Rename File
app.put('/api/docs/file/rename', (req, res) => {
  try {
    const { file_key, new_name } = req.body || {};
    const cleanName = String(new_name || '').replace(/[\/\\]/g, '').trim();
    if (!cleanName) return res.status(400).json({ success: false, message: 'Valid file name is required' });

    const record = db.prepare('SELECT * FROM doc_store_files WHERE file_key = ? OR id = ?').get(file_key, file_key);
    if (!record) return res.status(404).json({ success: false, message: 'File not found' });

    const nowIso = new Date().toISOString();
    db.prepare('UPDATE doc_store_files SET file_name = ?, updated_at = ? WHERE id = ?').run(cleanName, nowIso, record.id);
    res.json({ success: true, message: `Renamed to "${cleanName}" successfully`, file_name: cleanName });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Rename Folder
app.put('/api/docs/folder/rename', (req, res) => {
  try {
    const { folder_path, new_name } = req.body || {};
    const oldFolder = folder_path ? (folder_path.endsWith('/') ? folder_path : `${folder_path}/`) : '';
    if (!oldFolder || oldFolder === '/') return res.status(400).json({ success: false, message: 'Cannot rename root folder' });

    const cleanName = String(new_name || '').replace(/[\/\\]/g, '').trim();
    if (!cleanName) return res.status(400).json({ success: false, message: 'Valid folder name is required' });

    const parts = oldFolder.replace(/^\/|\/$/g, '').split('/').filter(Boolean);
    parts.pop();
    const parentPrefix = parts.length > 0 ? `/${parts.join('/')}/` : '/';
    const newFolder = `${parentPrefix}${cleanName}/`;

    if (oldFolder === newFolder) {
      return res.json({ success: true, message: 'Folder name unchanged', new_folder_path: newFolder });
    }

    const existing = db.prepare('SELECT id FROM doc_store_files WHERE folder_path = ? OR substr(folder_path, 1, ?) = ? LIMIT 1').get(newFolder, newFolder.length, newFolder);
    if (existing) return res.status(400).json({ success: false, message: `Folder "${cleanName}" already exists` });

    const rows = db.prepare('SELECT id, file_name, folder_path FROM doc_store_files WHERE folder_path = ? OR substr(folder_path, 1, ?) = ?').all(oldFolder, oldFolder.length, oldFolder);
    const nowIso = new Date().toISOString();
    for (const row of rows) {
      const updatedFolderPath = `${newFolder}${row.folder_path.slice(oldFolder.length)}`;
      if (row.file_name === '.keep') {
        const newKeepKey = `${updatedFolderPath.replace(/^\/|\/$/g, '')}/.keep`;
        db.prepare('UPDATE doc_store_files SET folder_path = ?, file_key = ?, updated_at = ? WHERE id = ?').run(updatedFolderPath, newKeepKey, nowIso, row.id);
      } else {
        db.prepare('UPDATE doc_store_files SET folder_path = ?, updated_at = ? WHERE id = ?').run(updatedFolderPath, nowIso, row.id);
      }
    }
    res.json({ success: true, message: `Folder renamed to "${cleanName}" successfully`, new_folder_path: newFolder });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Update / Live Edit file content
app.put('/api/docs/file/:key(*)', (req, res) => {
  try {
    const fileKey = req.params.key;
    const record = db.prepare('SELECT * FROM doc_store_files WHERE file_key = ? OR id = ?').get(fileKey, fileKey);
    if (!record) return res.status(404).json({ success: false, message: 'File not found' });

    const { content, file_data_base64, content_type } = req.body || {};
    let fileSize = record.file_size || 0;
    if (file_data_base64) {
      fileSize = Buffer.from(file_data_base64, 'base64').length;
    } else if (typeof content === 'string') {
      fileSize = Buffer.byteLength(content, 'utf8');
    }

    const modifiedAt = new Date().toISOString();
    db.prepare('UPDATE doc_store_files SET file_size = ?, content_type = ?, modified_at = ?, updated_at = ? WHERE id = ?')
      .run(fileSize, content_type || record.content_type, modifiedAt, modifiedAt, record.id);

    res.json({ success: true, message: `"${record.file_name}" saved successfully`, file_size: fileSize, modified_at: modifiedAt });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Delete file
app.delete('/api/docs/file/:key(*)', (req, res) => {
  try {
    const fileKey = req.params.key;
    db.prepare('DELETE FROM doc_store_files WHERE file_key = ? OR id = ?').run(fileKey, fileKey);
    res.json({ success: true, message: 'File deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Delete folder and all its contents
app.delete('/api/docs/folder', (req, res) => {
  try {
    const folder_path = req.query?.folder_path || req.body?.folder_path || '';
    const normalized = folder_path ? (folder_path.startsWith('/') ? folder_path : `/${folder_path}`) : '';
    const cleanFolder = normalized ? (normalized.endsWith('/') ? normalized : `${normalized}/`) : '';
    if (!cleanFolder || cleanFolder === '/') {
      return res.status(400).json({ success: false, message: 'Cannot delete root folder' });
    }
    db.prepare('DELETE FROM doc_store_files WHERE folder_path = ? OR substr(folder_path, 1, ?) = ?').run(cleanFolder, cleanFolder.length, cleanFolder);
    res.json({ success: true, message: `Folder "${cleanFolder}" and all contents deleted successfully` });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Get all files in a folder for download
app.get('/api/docs/folder/files', (req, res) => {
  try {
    const folder_path = req.query.folder_path || '';
    const cleanFolder = folder_path ? (folder_path.endsWith('/') ? folder_path : `${folder_path}/`) : '';
    const files = db.prepare("SELECT * FROM doc_store_files WHERE (folder_path = ? OR substr(folder_path, 1, ?) = ?) AND file_name != '.keep'").all(cleanFolder, cleanFolder.length, cleanFolder);
    res.json({ success: true, files });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Create folder
app.post('/api/docs/folder/create', (req, res) => {
  try {
    const { folder_name, parent_folder } = req.body;
    const cleanParent = parent_folder ? (parent_folder.endsWith('/') ? parent_folder : `${parent_folder}/`) : '/';
    const cleanName = String(folder_name || '').replace(/[^a-zA-Z0-9_\-\s]/g, '').trim();
    if (!cleanName) return res.status(400).json({ success: false, message: 'Valid folder name is required' });

    const newFolderPath = `${cleanParent}${cleanName}/`;
    const placeholderKey = `${newFolderPath.replace(/^\/|\/$/g, '')}/.keep`;

    db.prepare(`
      INSERT INTO doc_store_files (file_name, file_key, folder_path, file_size, content_type, storage_type, uploaded_by)
      VALUES ('.keep', ?, ?, 0, 'application/x-directory', 'R2', 'meet')
    `).run(placeholderKey, newFolderPath);

    res.json({
      success: true,
      message: `Folder "${cleanName}" created successfully`,
      folder_path: newFolderPath
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================================
// PASS MS ENDPOINTS (Password Management System)
// ==========================================================

// List Pass MS entries
app.get('/api/pass-ms/list', (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    let query = 'SELECT * FROM pass_ms_entries WHERE 1=1';
    const params = [];
    if (q) {
      query += ' AND (title LIKE ? OR url LIKE ? OR username LIKE ?)';
      const term = `%${q}%`;
      params.push(term, term, term);
    }
    query += ' ORDER BY id DESC';
    const entries = db.prepare(query).all(...params);
    res.json({ success: true, data: entries });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Add Pass MS entry
app.post('/api/pass-ms/entries', (req, res) => {
  try {
    const { title, url: siteUrl, username, password, notes } = req.body;
    if (!title || !username || !password) {
      return res.status(400).json({ success: false, message: 'Title, Username, and Password are required' });
    }
    const info = db.prepare(`
      INSERT INTO pass_ms_entries (title, url, username, password, notes)
      VALUES (?, ?, ?, ?, ?)
    `).run(title.trim(), (siteUrl || '').trim(), username.trim(), password.trim(), (notes || '').trim());
    res.json({ success: true, message: 'Password entry saved successfully', id: info.lastInsertRowid });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Update Pass MS entry
app.put('/api/pass-ms/entries/:id', (req, res) => {
  try {
    const { title, url: siteUrl, username, password, notes } = req.body;
    if (!title || !username || !password) {
      return res.status(400).json({ success: false, message: 'Title, Username, and Password are required' });
    }
    db.prepare(`
      UPDATE pass_ms_entries
      SET title = ?, url = ?, username = ?, password = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(title.trim(), (siteUrl || '').trim(), username.trim(), password.trim(), (notes || '').trim(), req.params.id);
    res.json({ success: true, message: 'Password entry updated successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Delete Pass MS entry
app.delete('/api/pass-ms/entries/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM pass_ms_entries WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Password entry deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================================
// OPS MODULE ENDPOINTS
// ==========================================================

app.get('/api/ops/list', (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    const status = (req.query.status || 'all').trim().toLowerCase();
    let query = 'SELECT * FROM ops_tasks WHERE 1=1';
    const params = [];
    if (q) {
      query += ' AND title LIKE ?';
      params.push(`%${q}%`);
    }
    if (status === 'pending') {
      query += ' AND is_done = 0';
    } else if (status === 'done') {
      query += ' AND is_done = 1';
    }
    query += ' ORDER BY id DESC';
    const rows = db.prepare(query).all(...params);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/ops/tasks', (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const work = String(req.body?.work || '').trim();
    if (!title || !work) {
      return res.status(400).json({ success: false, message: 'Title and Work are required' });
    }
    const info = db.prepare('INSERT INTO ops_tasks (title, work, is_done) VALUES (?, ?, 0)').run(title, work);
    const created = db.prepare('SELECT * FROM ops_tasks WHERE id = ?').get(info.lastInsertRowid);
    res.json({ success: true, message: 'OPS data added successfully', id: info.lastInsertRowid, data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/ops/tasks/:id', (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM ops_tasks WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ success: false, message: 'OPS task not found' });

    const newTitle = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
    const newWork = req.body?.work !== undefined ? String(req.body.work).trim() : existing.work;
    const newIsDone = req.body?.is_done !== undefined ? (req.body.is_done ? 1 : 0) : (existing.is_done ? 1 : 0);

    if (!newTitle || !newWork) {
      return res.status(400).json({ success: false, message: 'Title and Work cannot be empty' });
    }

    db.prepare(`
      UPDATE ops_tasks
      SET title = ?, work = ?, is_done = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(newTitle, newWork, newIsDone, req.params.id);

    const updated = db.prepare('SELECT * FROM ops_tasks WHERE id = ?').get(req.params.id);
    res.json({ success: true, message: 'OPS task updated successfully', data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/ops/tasks/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM ops_tasks WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'OPS task deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Dashboard Quick Note & QR URL
app.get('/api/dashboard/note', (req, res) => {
  try {
    const row = db.prepare('SELECT content, qr_url, updated_at FROM dashboard_notes WHERE id = 1').get();
    res.json({ success: true, content: row?.content || '', qr_url: row?.qr_url || '', updated_at: row?.updated_at || null });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/dashboard/note', (req, res) => {
  try {
    const existing = db.prepare('SELECT content, qr_url FROM dashboard_notes WHERE id = 1').get();
    const content = typeof req.body?.content === 'string' ? req.body.content : (existing?.content || '');
    const qrUrl = typeof req.body?.qr_url === 'string' ? req.body.qr_url : (existing?.qr_url || '');
    const nowIso = new Date().toISOString();
    db.prepare(`
      INSERT INTO dashboard_notes (id, content, qr_url, updated_at)
      VALUES (1, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET content = excluded.content, qr_url = excluded.qr_url, updated_at = excluded.updated_at
    `).run(content, qrUrl, nowIso);
    res.json({ success: true, content, qr_url: qrUrl, updated_at: nowIso });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================================
// INVESTMENT MODULE ENDPOINTS
// ==========================================================
app.get('/api/investments/list', (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    let query = 'SELECT * FROM investments WHERE 1=1';
    const params = [];
    if (q) {
      query += ' AND (title LIKE ? OR role_name LIKE ? OR remark LIKE ? OR inv_date LIKE ?)';
      const term = `%${q}%`;
      params.push(term, term, term, term);
    }
    query += ' ORDER BY inv_date DESC, id DESC';
    const rows = db.prepare(query).all(...params);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/investments', (req, res) => {
  try {
    const invDate = String(req.body?.inv_date || '').trim();
    const title = String(req.body?.title || '').trim();
    const amount = Number(req.body?.amount);
    const roleName = String(req.body?.role_name || '').trim();
    const remark = String(req.body?.remark || '').trim();

    if (!invDate || !title || !roleName || Number.isNaN(amount)) {
      return res.status(400).json({ success: false, message: 'Date, Title, Amount, and Role are required' });
    }
    const info = db.prepare(`
      INSERT INTO investments (inv_date, title, amount, role_name, remark)
      VALUES (?, ?, ?, ?, ?)
    `).run(invDate, title, amount, roleName, remark);
    const created = db.prepare('SELECT * FROM investments WHERE id = ?').get(info.lastInsertRowid);
    res.json({ success: true, message: 'Investment entry saved successfully!', id: info.lastInsertRowid, data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/investments/:id', (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM investments WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ success: false, message: 'Investment entry not found' });

    const invDate = req.body?.inv_date !== undefined ? String(req.body.inv_date).trim() : existing.inv_date;
    const title = req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
    const amount = req.body?.amount !== undefined ? Number(req.body.amount) : Number(existing.amount);
    const roleName = req.body?.role_name !== undefined ? String(req.body.role_name).trim() : existing.role_name;
    const remark = req.body?.remark !== undefined ? String(req.body.remark).trim() : (existing.remark || '');

    if (!invDate || !title || !roleName || Number.isNaN(amount)) {
      return res.status(400).json({ success: false, message: 'Date, Title, Amount, and Role are required' });
    }

    db.prepare(`
      UPDATE investments
      SET inv_date = ?, title = ?, amount = ?, role_name = ?, remark = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(invDate, title, amount, roleName, remark, req.params.id);

    const updated = db.prepare('SELECT * FROM investments WHERE id = ?').get(req.params.id);
    res.json({ success: true, message: 'Investment entry updated successfully!', data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/investments/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM investments WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Investment entry deleted successfully!' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================================
// API MODULE ENDPOINTS
// ==========================================================
app.get('/api/apis/list', (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    let query = 'SELECT * FROM api_entries WHERE 1=1';
    const params = [];
    if (q) {
      query += ' AND LOWER(title) LIKE LOWER(?)';
      params.push(`%${q}%`);
    }
    query += ' ORDER BY id DESC';
    const rows = db.prepare(query).all(...params);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.post('/api/apis', (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const apiUrl = String(req.body?.url || '').trim();
    const apiKey = String(req.body?.api_key || '').trim();
    if (!title || !apiUrl || !apiKey) {
      return res.status(400).json({ success: false, message: 'Title, URL aur Key teeno required hain!' });
    }
    const nowIso = new Date().toISOString();
    const info = db.prepare('INSERT INTO api_entries (title, url, api_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run(title, apiUrl, apiKey, nowIso, nowIso);
    const created = db.prepare('SELECT * FROM api_entries WHERE id = ?').get(info.lastInsertRowid);
    res.json({ success: true, message: 'API entry saved successfully!', data: created });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.put('/api/apis/:id', (req, res) => {
  try {
    const title = String(req.body?.title || '').trim();
    const apiUrl = String(req.body?.url || '').trim();
    const apiKey = String(req.body?.api_key || '').trim();
    if (!title || !apiUrl || !apiKey) {
      return res.status(400).json({ success: false, message: 'Title, URL aur Key teeno required hain!' });
    }
    const nowIso = new Date().toISOString();
    db.prepare('UPDATE api_entries SET title = ?, url = ?, api_key = ?, updated_at = ? WHERE id = ?')
      .run(title, apiUrl, apiKey, nowIso, req.params.id);
    const updated = db.prepare('SELECT * FROM api_entries WHERE id = ?').get(req.params.id);
    res.json({ success: true, message: 'API entry updated successfully!', data: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.delete('/api/apis/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM api_entries WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'API entry deleted successfully!' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// ==========================================================
// 1 TO 1 GROUP CHAT APP ENDPOINTS
// ==========================================================

// 1. Members: List all members with group_count
app.get('/api/chat/members', (req, res) => {
  try {
    const members = db.prepare(`
      SELECT cm.id, cm.name, cm.avatar_color, cm.created_at,
             COUNT(DISTINCT cg.id) as group_count,
             COUNT(DISTINCT cg.id) as groups_count
      FROM chat_members cm
      LEFT JOIN chat_group_members cgm ON cm.id = cgm.member_id
      LEFT JOIN chat_groups cg ON cgm.group_id = cg.id
      GROUP BY cm.id
      ORDER BY cm.name ASC
    `).all();
    res.json({ success: true, members });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 2. Members: Add member
app.post('/api/chat/members', (req, res) => {
  try {
    const { name, avatar_color } = req.body;
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Member name is required' });
    }
    const existing = db.prepare('SELECT id FROM chat_members WHERE LOWER(name) = LOWER(?)').get(cleanName);
    if (existing) {
      return res.status(400).json({ success: false, message: `Member "${cleanName}" already exists!` });
    }
    const colors = ['#2563EB', '#7C3AED', '#059669', '#D97706', '#DC2626', '#0891B2', '#4F46E5', '#EA580C', '#0D9488'];
    const assignedColor = avatar_color || colors[Math.floor(Math.random() * colors.length)];
    const info = db.prepare('INSERT INTO chat_members (name, avatar_color) VALUES (?, ?)').run(cleanName, assignedColor);
    res.json({
      success: true,
      message: 'Member added successfully',
      member: { id: info.lastInsertRowid, name: cleanName, avatar_color: assignedColor }
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 3. Members: Update member
app.put('/api/chat/members/:id', (req, res) => {
  try {
    const { name, avatar_color } = req.body;
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Member name is required' });
    }
    db.prepare('UPDATE chat_members SET name = ?, avatar_color = ? WHERE id = ?').run(
      cleanName, avatar_color || '#2563EB', req.params.id
    );
    res.json({ success: true, message: 'Member updated successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 4. Members: Delete member
app.delete('/api/chat/members/:id', (req, res) => {
  try {
    const id = req.params.id;
    db.prepare('DELETE FROM chat_group_members WHERE member_id = ?').run(id);
    db.prepare('DELETE FROM chat_members WHERE id = ?').run(id);
    res.json({ success: true, message: 'Member deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 5. Groups: List groups with populated members & last message
app.get('/api/chat/groups', (req, res) => {
  try {
    const q = (req.query.q || '').trim();
    let query = 'SELECT * FROM chat_groups WHERE 1=1';
    const params = [];
    if (q) {
      query += ' AND (name LIKE ? OR description LIKE ?)';
      params.push(`%${q}%`, `%${q}%`);
    }
    query += ' ORDER BY updated_at DESC, id DESC';
    const groups = db.prepare(query).all(...params);

    const enriched = groups.map(g => {
      const members = db.prepare(`
        SELECT cm.id, cm.name, cm.avatar_color
        FROM chat_group_members cgm
        JOIN chat_members cm ON cgm.member_id = cm.id
        WHERE cgm.group_id = ?
        ORDER BY cm.name ASC
      `).all(g.id);

      const lastMsg = db.prepare(`
        SELECT message, sender_name, created_at
        FROM chat_messages
        WHERE group_id = ?
        ORDER BY id DESC LIMIT 1
      `).get(g.id);

      return {
        ...g,
        members: members || [],
        member_count: (members || []).length,
        last_message: lastMsg || null
      };
    });

    res.json({ success: true, groups: enriched });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 6. Groups: Create group with multi-member support
app.post('/api/chat/groups', (req, res) => {
  try {
    const { name, description, logo_url, member_ids } = req.body;
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Group name is required' });
    }
    const info = db.prepare(`
      INSERT INTO chat_groups (name, description, logo_url, created_by)
      VALUES (?, ?, ?, 'meet')
    `).run(cleanName, String(description || '').trim(), String(logo_url || '💬').trim());

    const newGid = info.lastInsertRowid;

    if (Array.isArray(member_ids) && member_ids.length > 0) {
      const insStmt = db.prepare('INSERT OR IGNORE INTO chat_group_members (group_id, member_id) VALUES (?, ?)');
      for (const mid of member_ids) {
        insStmt.run(newGid, mid);
      }
    }

    db.prepare(`
      INSERT INTO chat_messages (group_id, sender_name, message, mentions)
      VALUES (?, 'System', 'Group created. Start your conversation!', '[]')
    `).run(newGid);

    res.json({ success: true, message: 'Group created successfully', group_id: newGid });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 7. Groups: Update group (Name, Description, Logo, Members)
app.put('/api/chat/groups/:id', (req, res) => {
  try {
    const id = req.params.id;
    const { name, description, logo_url, member_ids } = req.body;
    const cleanName = String(name || '').trim();
    if (!cleanName) {
      return res.status(400).json({ success: false, message: 'Group name is required' });
    }

    db.prepare(`
      UPDATE chat_groups
      SET name = ?, description = ?, logo_url = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(cleanName, String(description || '').trim(), String(logo_url || '💬').trim(), id);

    if (Array.isArray(member_ids)) {
      db.prepare('DELETE FROM chat_group_members WHERE group_id = ?').run(id);
      const insStmt = db.prepare('INSERT OR IGNORE INTO chat_group_members (group_id, member_id) VALUES (?, ?)');
      for (const mid of member_ids) {
        insStmt.run(id, mid);
      }
    }

    res.json({ success: true, message: 'Group updated successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 8. Groups: Delete group
app.delete('/api/chat/groups/:id', (req, res) => {
  try {
    const id = req.params.id;
    db.prepare('DELETE FROM chat_messages WHERE group_id = ?').run(id);
    db.prepare('DELETE FROM chat_group_members WHERE group_id = ?').run(id);
    db.prepare('DELETE FROM chat_groups WHERE id = ?').run(id);
    res.json({ success: true, message: 'Group deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 9. Group Members: Get members of group
app.get('/api/chat/groups/:id/members', (req, res) => {
  try {
    const members = db.prepare(`
      SELECT cm.id, cm.name, cm.avatar_color
      FROM chat_group_members cgm
      JOIN chat_members cm ON cgm.member_id = cm.id
      WHERE cgm.group_id = ?
      ORDER BY cm.name ASC
    `).all(req.params.id);
    res.json({ success: true, members });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 10. Group Members: Update members of group (Add/Remove)
app.post('/api/chat/groups/:id/members', (req, res) => {
  try {
    const id = req.params.id;
    const { member_ids } = req.body;
    if (!Array.isArray(member_ids)) {
      return res.status(400).json({ success: false, message: 'member_ids array required' });
    }
    db.prepare('DELETE FROM chat_group_members WHERE group_id = ?').run(id);
    const insStmt = db.prepare('INSERT OR IGNORE INTO chat_group_members (group_id, member_id) VALUES (?, ?)');
    for (const mid of member_ids) {
      insStmt.run(id, mid);
    }
    res.json({ success: true, message: 'Group members updated successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 11. Messages: Get messages for group (with real-time delta polling support via ?since=)
app.get('/api/chat/messages', (req, res) => {
  try {
    const groupId = req.query.group_id;
    const since = req.query.since;
    if (!groupId) {
      return res.status(400).json({ success: false, message: 'group_id required' });
    }

    let q = 'SELECT * FROM chat_messages WHERE group_id = ?';
    const params = [groupId];
    if (since && Number(since)) {
      q += ' AND id > ?';
      params.push(Number(since));
    }
    q += ' ORDER BY id ASC LIMIT 300';

    const messages = db.prepare(q).all(...params);
    res.json({ success: true, messages });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 12. Messages: Send message
app.post('/api/chat/messages', (req, res) => {
  try {
    const { group_id, sender_name, message, mentions, reply_to } = req.body;
    const cleanMsg = String(message || '').trim();
    if (!group_id || !cleanMsg) {
      return res.status(400).json({ success: false, message: 'group_id and message are required' });
    }

    const sender = String(sender_name || 'meet').trim();
    const mentionsJson = Array.isArray(mentions) ? JSON.stringify(mentions) : (typeof mentions === 'string' ? mentions : '[]');
    const replyStr = reply_to ? (typeof reply_to === 'string' ? reply_to : JSON.stringify(reply_to)) : null;

    const info = db.prepare(`
      INSERT INTO chat_messages (group_id, sender_name, message, mentions, reply_to)
      VALUES (?, ?, ?, ?, ?)
    `).run(group_id, sender, cleanMsg, mentionsJson, replyStr);

    db.prepare('UPDATE chat_groups SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(group_id);

    const msgObj = {
      id: info.lastInsertRowid,
      group_id: Number(group_id),
      sender_name: sender,
      message: cleanMsg,
      mentions: mentionsJson,
      reply_to: replyStr,
      created_at: new Date().toISOString()
    };

    res.json({ success: true, message: msgObj });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// 13. Messages: Delete message
app.delete('/api/chat/messages/:id', (req, res) => {
  try {
    db.prepare('DELETE FROM chat_messages WHERE id = ?').run(req.params.id);
    res.json({ success: true, message: 'Message deleted' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`   SURVEY PORTAL SERVER RUNNING ON PORT ${PORT} `);
  console.log(`   Login: meet / New@1020                      `);
  console.log(`===============================================`);
});

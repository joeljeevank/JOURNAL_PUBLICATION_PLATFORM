'use strict';

require('dotenv').config();

const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const { Worker } = require('worker_threads');
const express = require('express');
const session = require('express-session');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const multer = require('multer');
const nodemailer = require('nodemailer');
const { PDFParse } = require('pdf-parse');
const jsDiff = require('diff');
const {
  buildPublishedPdfWithCover,
  renderPublishedArticleHtml,
} = require('./publication-template');

// ---------------------------------------------------------------------------
// Configuration & Startup Checks
// ---------------------------------------------------------------------------
const PORT = Number(process.env.PORT) || 5000;
const FRONTEND_URL = (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const SESSION_SECRET = process.env.SESSION_SECRET;
const BCRYPT_ROUNDS = 12;
const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

if (!SESSION_SECRET || SESSION_SECRET.length < 16) {
  console.error(
    'ERROR: SESSION_SECRET is missing or too short in backend/.env.\n' +
      'Generate one with:\n' +
      '  node -e "console.log(require(\'crypto\').randomBytes(48).toString(\'hex\'))"'
  );
  process.exit(1);
}

const VIEWS_DIR = path.join(__dirname, 'views');
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');

// Ensure private uploads folder exists
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const ALLOWED_SUBJECT_AREAS = [
  'Computer Science & IT',
  'Pure & Applied Sciences',
  'Commerce & Finance',
  'Management & Economics',
  'Humanities & Social Sciences',
  'Interdisciplinary Studies',
];

const SESSION_COOKIE_NAME = 'campus_scholar.sid';

// ---------------------------------------------------------------------------
// MySQL Connection Pool (credentials strictly from .env)
// ---------------------------------------------------------------------------
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'journalpublication',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
});

// ---------------------------------------------------------------------------
// Express App & Security Middleware
// ---------------------------------------------------------------------------
const app = express();

if (IS_PRODUCTION) {
  app.set('trust proxy', 1);
}

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '0');
  next();
});

app.use(express.urlencoded({ extended: false, limit: '256kb' }));
app.use(express.json({ limit: '256kb' }));

app.use(
  session({
    name: SESSION_COOKIE_NAME,
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: IS_PRODUCTION,
      maxAge: 1000 * 60 * 60 * 24, // 24 hours
    },
  })
);

// Serve ONLY public assets (CSS, client JS, brand images/videos).
// Neither /views nor /uploads is ever exposed through express.static.
app.use(express.static(PUBLIC_DIR, { dotfiles: 'ignore', index: false }));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function wantsJson(req) {
  const accept = String(req.headers.accept || '');
  return (
    req.path.startsWith('/api/') ||
    accept.includes('application/json') ||
    req.headers['x-requested-with'] === 'fetch'
  );
}

function sanitizeOriginalFilename(rawName) {
  const base = path.basename(String(rawName || 'manuscript.pdf'));
  const cleaned = base
    .replace(/[\r\n\t\0"]/g, '')
    .replace(/[^\w.\-() ]+/g, '_')
    .trim();
  if (!cleaned) return 'manuscript.pdf';
  const withExt = cleaned.toLowerCase().endsWith('.pdf')
    ? cleaned
    : `${cleaned}.pdf`;
  return withExt.slice(0, 255);
}

function sanitizeDownloadHeaderFilename(rawName) {
  return sanitizeOriginalFilename(rawName).replace(/[^a-zA-Z0-9._\-() ]/g, '_');
}

async function safeUnlink(filePath) {
  if (!filePath) return;
  try {
    await fsp.unlink(filePath);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error('Failed to remove temporary upload:', err.message);
    }
  }
}

// Verify genuine PDF header magic bytes ("%PDF-") on the server
async function hasPdfMagicBytes(filePath) {
  let handle;
  try {
    handle = await fsp.open(filePath, 'r');
    const buffer = Buffer.alloc(5);
    const { bytesRead } = await handle.read(buffer, 0, 5, 0);
    if (bytesRead < 5) return false;
    return (
      buffer[0] === 0x25 && // %
      buffer[1] === 0x50 && // P
      buffer[2] === 0x44 && // D
      buffer[3] === 0x46 && // F
      buffer[4] === 0x2d // -
    );
  } catch {
    return false;
  } finally {
    if (handle) await handle.close();
  }
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}

function isValidOrcid(orcid) {
  return /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(orcid);
}

function isValidPhone(phone) {
  return /^[+\d][\d\s\-()]{5,14}$/.test(phone);
}

function destroySessionAndCookie(req, res, callback) {
  req.session.destroy((err) => {
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: IS_PRODUCTION,
    });
    callback(err);
  });
}

// ---------------------------------------------------------------------------
// Auth Middleware
// ---------------------------------------------------------------------------
async function requireAuth(req, res, next) {
  const sessionUser = req.session && req.session.user;
  if (!sessionUser || !sessionUser.user_id) {
    if (wantsJson(req)) {
      return res.status(401).json({
        error: 'Please log in to continue.',
        redirect: '/login',
      });
    }
    return res.redirect('/login');
  }

  // Re-verify account is still active and check must_change_password in database
  try {
    const [rows] = await pool.execute(
      'SELECT user_id, full_name, email, role, department, institution, is_active, must_change_password FROM users WHERE user_id = ? LIMIT 1',
      [sessionUser.user_id]
    );

    if (rows.length === 0 || !rows[0].is_active) {
      return destroySessionAndCookie(req, res, () => {
        if (wantsJson(req)) {
          return res.status(403).json({
            error: 'Your account is disabled or no longer available.',
            redirect: '/login?error=disabled',
          });
        }
        return res.redirect('/login?error=disabled');
      });
    }

    const mustChangePassword = Boolean(rows[0].must_change_password);

    // Refresh safe user metadata in session
    req.session.user = {
      user_id: rows[0].user_id,
      full_name: rows[0].full_name,
      email: rows[0].email,
      role: rows[0].role,
      department: rows[0].department,
      institution: rows[0].institution,
      must_change_password: mustChangePassword,
    };

    // Block access to all other protected pages until temporary password is changed
    const currentPath = req.path;
    if (
      mustChangePassword &&
      currentPath !== '/change-password' &&
      currentPath !== '/logout' &&
      currentPath !== '/api/me'
    ) {
      if (wantsJson(req)) {
        return res.status(403).json({
          error: 'Please change your temporary password before continuing.',
          redirect: '/change-password',
        });
      }
      return res.redirect('/change-password');
    }

    return next();
  } catch (err) {
    console.error('Auth verification error:', err);
    if (wantsJson(req)) {
      return res.status(500).json({ error: 'Unable to verify session right now.' });
    }
    return res.status(500).send('Unable to verify session right now.');
  }
}

function redirectIfAuthenticated(req, res, next) {
  if (req.session && req.session.user && req.session.user.user_id) {
    return res.redirect('/submit');
  }
  return next();
}

// ---------------------------------------------------------------------------
// Multer Upload Configuration (PDF only, max 10 MB, unique filename)
// ---------------------------------------------------------------------------
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${Date.now()}-${crypto.randomUUID()}.pdf`;
    cb(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    const mime = String(file.mimetype || '').toLowerCase();
    if (ext !== '.pdf' || mime !== 'application/pdf') {
      const err = new Error('Only PDF files (.pdf) are allowed.');
      err.code = 'INVALID_FILE_TYPE';
      return cb(err, false);
    }
    return cb(null, true);
  },
});

function handlePdfUpload(req, res, next) {
  upload.single('paper_pdf')(req, res, (err) => {
    if (!err) return next();

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        const message = 'The PDF file exceeds the maximum allowed size of 10 MB.';
        return wantsJson(req)
          ? res.status(400).json({ error: message })
          : res.redirect(`/submit?error=${encodeURIComponent(message)}`);
      }
      const message = 'File upload failed. Please attach a single PDF file.';
      return wantsJson(req)
        ? res.status(400).json({ error: message })
        : res.redirect(`/submit?error=${encodeURIComponent(message)}`);
    }

    const message =
      err.code === 'INVALID_FILE_TYPE'
        ? 'Only valid PDF files (.pdf) are accepted.'
        : 'Unable to process the uploaded file.';
    return wantsJson(req)
      ? res.status(400).json({ error: message })
      : res.redirect(`/submit?error=${encodeURIComponent(message)}`);
  });
}

// ---------------------------------------------------------------------------
// Direct .env Email & SMTP Settings API (Localhost Admin Only)
// Updates allowlisted MAIL_* / SMTP_* keys directly inside backend/.env
// without exposing SMTP_PASS back to the browser.
// ---------------------------------------------------------------------------
const ENV_FILE_PATH = path.join(__dirname, '.env');
const SMTP_DEFAULTS_PATH = path.join(__dirname, '.smtp-defaults.json');
const ALLOWED_EMAIL_ENV_KEYS = [
  'MAIL_FROM_NAME',
  'MAIL_FROM_ADDRESS',
  'MAIL_REPLY_TO',
  'MAIL_SUBJECT_PREFIX',
  'MAIL_SIGNATURE',
  'SMTP_HOST',
  'SMTP_PORT',
  'SMTP_SECURE',
  'SMTP_USER',
  'SMTP_PASS',
];

function ensureDefaultSmtpSnapshot() {
  if (fs.existsSync(SMTP_DEFAULTS_PATH)) return;
  if (!process.env.MAIL_FROM_ADDRESS && !process.env.SMTP_USER && !process.env.SMTP_PASS) return;
  const snapshot = {};
  ALLOWED_EMAIL_ENV_KEYS.forEach((key) => {
    snapshot[key] = process.env[key] || '';
  });
  try {
    fs.writeFileSync(SMTP_DEFAULTS_PATH, JSON.stringify(snapshot, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
  } catch (err) {
    console.warn('Could not save SMTP defaults snapshot:', err.message);
  }
}

function isLocalhostRequest(req) {
  const ip = String(req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '');
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function setEmailCors(req, res) {
  const origin = req.headers.origin;
  if (origin === FRONTEND_URL) {
    res.setHeader('Access-Control-Allow-Origin', FRONTEND_URL);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
}

function sanitizeEnvValue(raw) {
  return String(raw == null ? '' : raw)
    .replace(/[\r\n\0]+/g, ' ')
    .trim();
}

function formatEnvLineValue(val) {
  if (/[\s#"']/.test(val)) {
    return `"${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return val;
}

function updateEnvFileKeys(updates) {
  const rawContent = fs.existsSync(ENV_FILE_PATH)
    ? fs.readFileSync(ENV_FILE_PATH, 'utf8')
    : '';
  const lines = rawContent.length > 0 ? rawContent.split(/\r?\n/) : [];
  const handled = new Set();

  const updatedLines = lines.map((line) => {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (!match) return line;
    const key = match[1];
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      handled.add(key);
      return `${key}=${formatEnvLineValue(updates[key])}`;
    }
    return line;
  });

  Object.keys(updates).forEach((key) => {
    if (!handled.has(key)) {
      updatedLines.push(`${key}=${formatEnvLineValue(updates[key])}`);
    }
  });

  const nextContent = `${updatedLines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
  const tmpPath = `${ENV_FILE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, nextContent, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, ENV_FILE_PATH);

  // Reflect changes immediately in current process without requiring restart
  Object.keys(updates).forEach((key) => {
    process.env[key] = updates[key];
  });
}

app.options('/api/settings/email', (req, res) => {
  setEmailCors(req, res);
  return res.sendStatus(204);
});

app.get('/api/settings/email', (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  return res.json({
    fromName: process.env.MAIL_FROM_NAME || '',
    fromAddress: process.env.MAIL_FROM_ADDRESS || '',
    replyTo: process.env.MAIL_REPLY_TO || '',
    subjectPrefix: process.env.MAIL_SUBJECT_PREFIX || '',
    signature: process.env.MAIL_SIGNATURE || '',
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: process.env.SMTP_PORT || '587',
    smtpSecure: process.env.SMTP_SECURE === 'true' ? 'true' : 'false',
    smtpUser: process.env.SMTP_USER || '',
    hasPassword: Boolean(process.env.SMTP_PASS),
  });
});

app.put('/api/settings/email', (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  const body = req.body || {};
  const fromName = sanitizeEnvValue(body.fromName);
  const fromAddress = sanitizeEnvValue(body.fromAddress);
  const replyTo = sanitizeEnvValue(body.replyTo);
  const subjectPrefix = sanitizeEnvValue(body.subjectPrefix);
  const signature = sanitizeEnvValue(body.signature);
  const smtpHost = sanitizeEnvValue(body.smtpHost);
  const smtpPort = sanitizeEnvValue(body.smtpPort || '587');
  const smtpSecure = body.smtpSecure === 'true' || body.smtpSecure === true ? 'true' : 'false';
  const smtpUser = sanitizeEnvValue(body.smtpUser);
  const hasNewPassword = typeof body.smtpPass === 'string' && body.smtpPass.length > 0;

  if (!fromAddress || !isValidEmail(fromAddress)) {
    return res.status(400).json({ error: 'Please enter a valid From Email Address.' });
  }
  if (replyTo && !isValidEmail(replyTo)) {
    return res.status(400).json({ error: 'Please enter a valid Reply-To Email Address.' });
  }
  if (!smtpHost) {
    return res.status(400).json({ error: 'SMTP Host is required.' });
  }
  if (!/^\d{1,5}$/.test(smtpPort) || Number(smtpPort) < 1 || Number(smtpPort) > 65535) {
    return res.status(400).json({ error: 'SMTP Port must be between 1 and 65535.' });
  }

  const updates = {
    MAIL_FROM_NAME: fromName,
    MAIL_FROM_ADDRESS: fromAddress,
    MAIL_REPLY_TO: replyTo || fromAddress,
    MAIL_SUBJECT_PREFIX: subjectPrefix,
    MAIL_SIGNATURE: signature,
    SMTP_HOST: smtpHost,
    SMTP_PORT: smtpPort,
    SMTP_SECURE: smtpSecure,
    SMTP_USER: smtpUser || fromAddress,
  };

  // Only overwrite SMTP_PASS when the user explicitly provides a new password
  if (hasNewPassword) {
    const cleanedPass = sanitizeEnvValue(body.smtpPass);
    // Strip spaces for Gmail app passwords so "xxxx xxxx xxxx xxxx" works seamlessly
    updates.SMTP_PASS = smtpHost.toLowerCase().includes('gmail')
      ? cleanedPass.replace(/\s+/g, '')
      : cleanedPass;
  }

  // Enforce explicit allowlist
  const safeUpdates = {};
  ALLOWED_EMAIL_ENV_KEYS.forEach((key) => {
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      safeUpdates[key] = updates[key];
    }
  });

  try {
    ensureDefaultSmtpSnapshot();
    updateEnvFileKeys(safeUpdates);
    return res.json({
      ok: true,
      message: 'Email & SMTP settings updated directly in backend/.env.',
      hasPassword: Boolean(process.env.SMTP_PASS),
    });
  } catch (err) {
    console.error('Failed to update backend/.env:', err);
    return res.status(500).json({
      error: 'Could not write to backend/.env. Check file permissions and try again.',
    });
  }
});

app.options('/api/settings/email/reset', (req, res) => {
  setEmailCors(req, res);
  return res.sendStatus(204);
});

app.post('/api/settings/email/reset', (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  try {
    if (!fs.existsSync(SMTP_DEFAULTS_PATH)) {
      return res.status(404).json({
        error: 'No saved default SMTP snapshot found yet. Please check backend/.env.',
      });
    }
    const raw = fs.readFileSync(SMTP_DEFAULTS_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    const safeDefaults = {};
    ALLOWED_EMAIL_ENV_KEYS.forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(parsed, key)) {
        safeDefaults[key] = sanitizeEnvValue(parsed[key]);
      }
    });

    updateEnvFileKeys(safeDefaults);

    return res.json({
      ok: true,
      message: 'Default Email & App Password settings have been restored in backend/.env.',
      settings: {
        fromName: safeDefaults.MAIL_FROM_NAME || '',
        fromAddress: safeDefaults.MAIL_FROM_ADDRESS || '',
        replyTo: safeDefaults.MAIL_REPLY_TO || '',
        subjectPrefix: safeDefaults.MAIL_SUBJECT_PREFIX || '',
        signature: safeDefaults.MAIL_SIGNATURE || '',
        smtpHost: safeDefaults.SMTP_HOST || '',
        smtpPort: safeDefaults.SMTP_PORT || '587',
        smtpSecure: safeDefaults.SMTP_SECURE === 'true' ? 'true' : 'false',
        smtpUser: safeDefaults.SMTP_USER || '',
        hasPassword: Boolean(safeDefaults.SMTP_PASS),
      },
    });
  } catch (err) {
    console.error('Failed to reset SMTP defaults:', err);
    return res.status(500).json({
      error: 'Could not restore default SMTP settings right now.',
    });
  }
});

app.options('/api/settings/email/test', (req, res) => {
  setEmailCors(req, res);
  return res.sendStatus(204);
});

app.post('/api/settings/email/test', async (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  const body = req.body || {};
  const fromName = sanitizeEnvValue(body.fromName || process.env.MAIL_FROM_NAME || 'The Campus Scholar');
  const fromAddress = sanitizeEnvValue(body.fromAddress || process.env.MAIL_FROM_ADDRESS || '');
  const replyTo = sanitizeEnvValue(body.replyTo || process.env.MAIL_REPLY_TO || fromAddress);
  const subjectPrefix = sanitizeEnvValue(
    body.subjectPrefix || process.env.MAIL_SUBJECT_PREFIX || '[The Campus Scholar]'
  );
  const signature = sanitizeEnvValue(
    body.signature ||
      process.env.MAIL_SIGNATURE ||
      'Editorial Office — The Campus Scholar, Madras Christian College'
  );
  const smtpHost = sanitizeEnvValue(body.smtpHost || process.env.SMTP_HOST || '');
  const smtpPort = Number(sanitizeEnvValue(body.smtpPort || process.env.SMTP_PORT || '587'));
  const smtpSecure =
    body.smtpSecure === 'true' ||
    body.smtpSecure === true ||
    smtpPort === 465 ||
    (body.smtpSecure === undefined && process.env.SMTP_SECURE === 'true');
  const smtpUser = sanitizeEnvValue(body.smtpUser || process.env.SMTP_USER || fromAddress);
  const rawPass =
    typeof body.smtpPass === 'string' && body.smtpPass.length > 0
      ? sanitizeEnvValue(body.smtpPass)
      : sanitizeEnvValue(process.env.SMTP_PASS || '');
  const smtpPass = smtpHost.toLowerCase().includes('gmail')
    ? rawPass.replace(/\s+/g, '')
    : rawPass;
  const toAddress = sanitizeEnvValue(body.testTo || fromAddress);

  if (!fromAddress || !isValidEmail(fromAddress)) {
    return res.status(400).json({ error: 'Please enter a valid From Email Address.' });
  }
  if (!toAddress || !isValidEmail(toAddress)) {
    return res.status(400).json({ error: 'Please enter a valid recipient email for the test.' });
  }
  if (!smtpHost || !smtpUser || !smtpPass) {
    return res.status(400).json({
      error: 'SMTP Host, Username, and Password are required to send a test email.',
    });
  }
  if (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
    return res.status(400).json({ error: 'SMTP Port must be between 1 and 65535.' });
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth: { user: smtpUser, pass: smtpPass },
    });

    await transporter.verify();

    const sentAt = new Date().toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });

    await transporter.sendMail({
      from: `"${fromName.replace(/"/g, '')}" <${fromAddress}>`,
      replyTo: replyTo || fromAddress,
      to: toAddress,
      subject: `${subjectPrefix} SMTP Test Email`,
      text: [
        'This is a test email from The Campus Scholar Email & SMTP Settings.',
        '',
        `From: ${fromName} <${fromAddress}>`,
        `SMTP Host: ${smtpHost}:${smtpPort} (${smtpSecure ? 'SSL' : 'STARTTLS'})`,
        `Sent At: ${sentAt}`,
        '',
        signature,
      ].join('\n'),
      html: `
        <div style="margin:0;padding:24px;background:#F8F7F3;font-family:Arial,Helvetica,sans-serif;color:#222222;">
          <div style="max-width:540px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E1D8;border-radius:10px;overflow:hidden;">
            <div style="background:#0B2545;padding:20px 24px;color:#FFFFFF;">
              <div style="font-size:18px;font-weight:700;">The Campus Scholar</div>
              <div style="font-size:12px;color:#D8E2EE;margin-top:2px;">SMTP Configuration Test Email</div>
            </div>
            <div style="padding:24px;">
              <p style="margin:0 0 14px;font-size:14px;color:#067647;font-weight:700;">
                &#10004; Your Email &amp; SMTP settings are working correctly!
              </p>
              <table style="width:100%;border-collapse:collapse;background:#F8F7F3;border:1px solid #E5E1D8;border-radius:6px;font-size:13px;">
                <tr>
                  <td style="padding:9px 12px;color:#525B66;width:36%;">From</td>
                  <td style="padding:9px 12px;color:#0B2545;font-weight:600;">${escapeHtml(fromName)} &lt;${escapeHtml(fromAddress)}&gt;</td>
                </tr>
                <tr>
                  <td style="padding:9px 12px;color:#525B66;border-top:1px solid #E5E1D8;">SMTP Server</td>
                  <td style="padding:9px 12px;color:#0B2545;border-top:1px solid #E5E1D8;">${escapeHtml(smtpHost)}:${escapeHtml(smtpPort)} (${smtpSecure ? 'SSL' : 'STARTTLS'})</td>
                </tr>
                <tr>
                  <td style="padding:9px 12px;color:#525B66;border-top:1px solid #E5E1D8;">Sent At</td>
                  <td style="padding:9px 12px;color:#0B2545;border-top:1px solid #E5E1D8;">${escapeHtml(sentAt)}</td>
                </tr>
              </table>
              <p style="margin:18px 0 0;font-size:12px;color:#737D89;border-top:1px solid #ECE9E1;padding-top:12px;">
                ${escapeHtml(signature)}
              </p>
            </div>
          </div>
        </div>
      `,
    });

    return res.json({
      ok: true,
      message: `Test email sent successfully to ${toAddress}.`,
    });
  } catch (err) {
    console.error('SMTP test email failed:', err);
    return res.status(500).json({
      error: `Test email failed: ${err.message || 'Unable to connect to SMTP server.'}`,
    });
  }
});

// ---------------------------------------------------------------------------
// Admin Login & Change Password API (Backed by MySQL users table)
// ---------------------------------------------------------------------------
const DEFAULT_ADMIN_EMAIL = 'admin@mcc.edu.in';
const DEFAULT_ADMIN_INITIAL_PASSWORD = process.env.DEFAULT_ADMIN_PASSWORD || 'admin123';

async function ensureDefaultAdminUser() {
  const [rows] = await pool.execute(
    'SELECT user_id FROM users WHERE email = ? LIMIT 1',
    [DEFAULT_ADMIN_EMAIL]
  );
  if (rows.length > 0) return;

  const passwordHash = await bcrypt.hash(DEFAULT_ADMIN_INITIAL_PASSWORD, BCRYPT_ROUNDS);
  await pool.execute(
    `INSERT INTO users
       (full_name, email, password_hash, role, department, institution, is_active, email_verified, must_change_password)
     VALUES
       ('Site Administrator', ?, ?, 'admin', 'Administration', 'Madras Christian College', TRUE, TRUE, FALSE)`,
    [DEFAULT_ADMIN_EMAIL, passwordHash]
  );
  console.log(`Seeded default admin account (${DEFAULT_ADMIN_EMAIL}) into MySQL users table.`);
}

app.options('/api/admin/login', (req, res) => {
  setEmailCors(req, res);
  return res.sendStatus(204);
});

app.options('/api/admin/change-password', (req, res) => {
  setEmailCors(req, res);
  return res.sendStatus(204);
});

app.post('/api/admin/login', async (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  const password = String((req.body && req.body.password) || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Please enter admin email and password.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT user_id, full_name, email, password_hash, role, is_active
       FROM users
       WHERE email = ? AND role = 'admin'
       LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid administrator email or password.' });
    }

    const admin = rows[0];
    const valid = await bcrypt.compare(password, admin.password_hash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid administrator email or password.' });
    }
    if (!admin.is_active) {
      return res.status(403).json({ error: 'This administrator account is disabled.' });
    }

    return res.json({
      ok: true,
      admin: {
        user_id: admin.user_id,
        email: admin.email,
        name: admin.full_name,
        role: admin.role,
      },
    });
  } catch (err) {
    console.error('Admin login error:', err);
    return res.status(500).json({ error: 'Unable to verify administrator credentials.' });
  }
});

app.post('/api/admin/change-password', async (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  const email = String((req.body && req.body.email) || '').trim().toLowerCase();
  const currentPassword = String((req.body && req.body.current_password) || '');
  const newPassword = String((req.body && req.body.new_password) || '');
  const confirmPassword = String((req.body && req.body.confirm_password) || '');

  if (!email) {
    return res.status(400).json({ error: 'Admin email is required.' });
  }
  if (!currentPassword) {
    return res.status(400).json({ error: 'Please enter your current password.' });
  }
  if (newPassword.length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
  }
  if (newPassword.length > 128) {
    return res.status(400).json({ error: 'New password must not exceed 128 characters.' });
  }
  if (newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'New password and confirm password do not match.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT user_id, password_hash, is_active
       FROM users
       WHERE email = ? AND role = 'admin'
       LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Administrator account not found in database.' });
    }

    const admin = rows[0];
    if (!admin.is_active) {
      return res.status(403).json({ error: 'Administrator account is disabled.' });
    }

    const currentValid = await bcrypt.compare(currentPassword, admin.password_hash);
    if (!currentValid) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const sameAsOld = await bcrypt.compare(newPassword, admin.password_hash);
    if (sameAsOld) {
      return res.status(400).json({
        error: 'New password must be different from your current password.',
      });
    }

    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await pool.execute(
      'UPDATE users SET password_hash = ?, must_change_password = FALSE WHERE user_id = ?',
      [newHash, admin.user_id]
    );

    return res.json({
      ok: true,
      message: 'Admin password updated successfully in MySQL.',
    });
  } catch (err) {
    console.error('Admin change password error:', err);
    return res.status(500).json({ error: 'Unable to update administrator password.' });
  }
});

// ---------------------------------------------------------------------------
// Localhost Admin Directory API (Reads live users & reviewers from MySQL)
// Never selects or exposes password_hash.
// ---------------------------------------------------------------------------
const ALLOWED_USER_ROLES = new Set([
  'author',
  'reviewer',
  'editor',
  'managing_editor',
  'associate_editor',
  'admin',
]);

function mapInviteRoleToDbRole(inviteRole) {
  if (inviteRole === 'Managing Editor') return 'managing_editor';
  if (inviteRole === 'Associate Editor') return 'associate_editor';
  return 'editor';
}

function getPostLoginRedirect(user) {
  if (user.must_change_password) {
    return '/change-password';
  }
  if (user.role === 'managing_editor' || user.role === 'associate_editor') {
    return '/editor-dashboard';
  }
  if (user.role === 'reviewer') {
    return '/reviewer-dashboard';
  }
  return '/submit';
}

app.options('/api/admin/users', (req, res) => {
  setEmailCors(req, res);
  return res.sendStatus(204);
});

app.options('/api/admin/users/:userId/status', (req, res) => {
  setEmailCors(req, res);
  return res.sendStatus(204);
});

app.options('/api/admin/users/:userId/role', (req, res) => {
  setEmailCors(req, res);
  return res.sendStatus(204);
});

app.get('/api/admin/users', async (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  const roleFilter = String(req.query.role || '').trim().toLowerCase();

  try {
    let query = `
      SELECT
        user_id,
        full_name,
        email,
        role,
        phone,
        department,
        institution,
        orcid_id,
        is_active,
        email_verified,
        created_at
      FROM users
    `;
    const params = [];

    if (roleFilter && ALLOWED_USER_ROLES.has(roleFilter)) {
      query += ' WHERE role = ?';
      params.push(roleFilter);
    }

    query += ' ORDER BY created_at DESC, user_id DESC';

    const [rows] = await pool.execute(query, params);
    return res.json({ users: rows });
  } catch (err) {
    console.error('Admin users query error:', err);
    return res.status(500).json({ error: 'Unable to load users from MySQL.' });
  }
});

app.patch('/api/admin/users/:userId/status', async (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user ID.' });
  }

  const isActive = Boolean(req.body && req.body.is_active);

  try {
    const [result] = await pool.execute(
      'UPDATE users SET is_active = ? WHERE user_id = ?',
      [isActive ? 1 : 0, userId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    return res.json({ ok: true, user_id: userId, is_active: isActive });
  } catch (err) {
    console.error('Admin user status update error:', err);
    return res.status(500).json({ error: 'Unable to update user status.' });
  }
});

app.patch('/api/admin/users/:userId/role', async (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  const userId = Number(req.params.userId);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Invalid user ID.' });
  }

  const role = String((req.body && req.body.role) || '').trim().toLowerCase();
  if (!ALLOWED_USER_ROLES.has(role)) {
    return res.status(400).json({ error: 'Invalid role.' });
  }

  try {
    const [result] = await pool.execute(
      'UPDATE users SET role = ? WHERE user_id = ?',
      [role, userId]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }
    return res.json({ ok: true, user_id: userId, role });
  } catch (err) {
    console.error('Admin user role update error:', err);
    return res.status(500).json({ error: 'Unable to update user role.' });
  }
});

// ---------------------------------------------------------------------------
// Editorial Team Invitation Workflow (Send Accept/Decline Email + Auto Password)
// ---------------------------------------------------------------------------
const ALLOWED_EDITORIAL_ROLES = new Set(['Managing Editor', 'Associate Editor']);

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hashInviteToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

function generateUniquePassword(length = 12) {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;

  // Guarantee at least one character from each class
  const chars = [
    upper[crypto.randomInt(0, upper.length)],
    lower[crypto.randomInt(0, lower.length)],
    digits[crypto.randomInt(0, digits.length)],
    symbols[crypto.randomInt(0, symbols.length)],
  ];

  while (chars.length < length) {
    chars.push(all[crypto.randomInt(0, all.length)]);
  }

  // Fisher-Yates shuffle using CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

function createMailTransporter() {
  const host = (process.env.SMTP_HOST || '').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const user = (process.env.SMTP_USER || process.env.MAIL_FROM_ADDRESS || '').trim();
  const rawPass = (process.env.SMTP_PASS || '').trim();
  const pass = host.toLowerCase().includes('gmail')
    ? rawPass.replace(/\s+/g, '')
    : rawPass;

  if (!host || !user || !pass) {
    throw new Error(
      'SMTP settings are incomplete. Please configure From Address and SMTP Password in /console -> Email & SMTP Settings.'
    );
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
}

async function ensureEditorialInvitationsTable() {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS editorial_invitations (
      invite_id INT PRIMARY KEY AUTO_INCREMENT,
      full_name VARCHAR(100) NOT NULL,
      email VARCHAR(150) NOT NULL,
      role VARCHAR(50) NOT NULL,
      department VARCHAR(100) NOT NULL,
      institution VARCHAR(150) NOT NULL,
      phone VARCHAR(20) NOT NULL,
      token_hash CHAR(64) NOT NULL UNIQUE,
      status ENUM('pending', 'accepted', 'declined') DEFAULT 'pending',
      user_id INT NULL,
      expires_at DATETIME NOT NULL,
      responded_at DATETIME NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_editorial_invitations_user
        FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON DELETE SET NULL
        ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

function renderInviteStatusPage({ title, heading, message, tone = 'info', credentials = null }) {
  const badgeColor =
    tone === 'success' ? '#067647' : tone === 'danger' ? '#B42318' : '#1F5F99';
  const badgeBg =
    tone === 'success' ? '#ECFDF3' : tone === 'danger' ? '#FEF3F2' : '#EBF3FC';
  const badgeBorder =
    tone === 'success' ? '#ABEFC6' : tone === 'danger' ? '#FECDCA' : '#BBD4EE';

  const credentialsHtml = credentials
    ? `
      <div style="margin:24px 0;padding:20px;background:#F8F7F3;border:1.5px solid #E5E1D8;border-radius:8px;text-align:left;">
        <p style="margin:0 0 12px;font-size:0.8rem;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#1F5F99;">Your Editorial Login Credentials</p>
        <div style="margin-bottom:12px;">
          <div style="font-size:0.78rem;color:#525B66;margin-bottom:4px;">Email Address</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;background:#FFFFFF;border:1px solid #D8D2C5;border-radius:6px;padding:10px 12px;">
            <code id="cred-email" style="font-size:0.95rem;color:#0B2545;font-weight:600;word-break:break-all;">${escapeHtml(credentials.email)}</code>
            <button type="button" onclick="copyText('cred-email', this)" style="background:#0B2545;color:#FFFFFF;border:none;border-radius:5px;padding:6px 10px;font-size:0.78rem;font-weight:600;cursor:pointer;white-space:nowrap;">Copy</button>
          </div>
        </div>
        <div style="margin-bottom:12px;">
          <div style="font-size:0.78rem;color:#525B66;margin-bottom:4px;">Auto-Generated Unique Password</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;background:#FFFFFF;border:1px solid #D8D2C5;border-radius:6px;padding:10px 12px;">
            <code id="cred-pass" style="font-size:1rem;color:#0B2545;font-weight:700;letter-spacing:0.04em;">${escapeHtml(credentials.password)}</code>
            <button type="button" onclick="copyText('cred-pass', this)" style="background:#0B2545;color:#FFFFFF;border:none;border-radius:5px;padding:6px 10px;font-size:0.78rem;font-weight:600;cursor:pointer;white-space:nowrap;">Copy</button>
          </div>
        </div>
        <p style="margin:0;font-size:0.82rem;color:#B42318;font-weight:500;">
          Please save this password now. For security, it is shown only once and is stored encrypted in the database.
        </p>
      </div>
      <a href="/login" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 24px;border-radius:6px;background:#E0A526;color:#0B2545;font-weight:700;text-decoration:none;font-size:0.95rem;">Go to Login &rarr;</a>
      <script>
        function copyText(id, btn) {
          var el = document.getElementById(id);
          if (!el || !navigator.clipboard) return;
          navigator.clipboard.writeText(el.textContent || '').then(function () {
            var old = btn.textContent;
            btn.textContent = 'Copied!';
            setTimeout(function () { btn.textContent = old; }, 1800);
          });
        }
      </script>
    `
    : `<a href="${escapeHtml(FRONTEND_URL)}" style="display:inline-flex;align-items:center;justify-content:center;padding:11px 22px;border-radius:6px;background:#0B2545;color:#FFFFFF;font-weight:600;text-decoration:none;font-size:0.92rem;">Return to The Campus Scholar</a>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)} — The Campus Scholar</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700&family=Fraunces:ital,opsz,wght@0,9..144,400..700;1,9..144,400..700&display=swap" rel="stylesheet" />
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F8F7F3;font-family:'Figtree',system-ui,sans-serif;color:#222222;padding:24px;">
  <div style="width:100%;max-width:540px;background:#FFFFFF;border:1px solid #E5E1D8;border-radius:12px;overflow:hidden;box-shadow:0 12px 34px rgba(11,37,69,0.1);">
    <div style="background:#0B2545;padding:22px 28px;color:#FFFFFF;">
      <div style="font-family:'Fraunces',Georgia,serif;font-size:1.15rem;font-weight:700;">The Campus Scholar</div>
      <div style="font-size:0.78rem;color:rgba(255,255,255,0.78);margin-top:2px;">Madras Christian College &middot; Editorial Team Invitation</div>
    </div>
    <div style="padding:32px 28px;text-align:center;">
      <span style="display:inline-block;padding:5px 12px;border-radius:999px;font-size:0.76rem;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;background:${badgeBg};color:${badgeColor};border:1px solid ${badgeBorder};margin-bottom:14px;">
        ${escapeHtml(title)}
      </span>
      <h1 style="margin:0 0 10px;font-family:'Fraunces',Georgia,serif;font-size:1.55rem;color:#0B2545;">${escapeHtml(heading)}</h1>
      <p style="margin:0 0 18px;font-size:0.95rem;color:#525B66;line-height:1.65;">${escapeHtml(message)}</p>
      ${credentialsHtml}
    </div>
  </div>
</body>
</html>`;
}

app.options('/api/admin/editorial-invitations', (req, res) => {
  setEmailCors(req, res);
  return res.sendStatus(204);
});

app.options('/api/admin/editorial-invitations/:inviteId', (req, res) => {
  setEmailCors(req, res);
  return res.sendStatus(204);
});

app.get('/api/admin/editorial-invitations', async (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  try {
    const [invitations] = await pool.execute(
      `SELECT
         ei.invite_id,
         ei.full_name,
         ei.email,
         ei.role,
         ei.department,
         ei.institution,
         ei.phone,
         ei.status,
         ei.user_id,
         u.role AS user_role,
         u.is_active AS user_is_active,
         ei.expires_at,
         ei.responded_at,
         ei.created_at
       FROM editorial_invitations ei
       LEFT JOIN users u ON u.user_id = ei.user_id
       ORDER BY ei.created_at DESC, ei.invite_id DESC`
    );

    const [acceptedMembers] = await pool.execute(
      `SELECT
         user_id,
         full_name,
         email,
         role,
         phone,
         department,
         institution,
         is_active,
         created_at
       FROM users
       WHERE role IN ('managing_editor', 'associate_editor')
       ORDER BY created_at DESC, user_id DESC`
    );

    return res.json({ invitations, acceptedMembers });
  } catch (err) {
    console.error('Load editorial invitations error:', err);
    return res.status(500).json({ error: 'Unable to load editorial invitations.' });
  }
});

app.post('/api/admin/editorial-invitations', async (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  const body = req.body || {};
  const fullName = String(body.name || body.fullName || '').trim();
  const role = String(body.role || '').trim();
  const department = String(body.department || '').trim();
  const institution = String(body.institution || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const phone = String(body.phone || '').trim();

  if (fullName.length < 2 || fullName.length > 100) {
    return res.status(400).json({ error: 'Please enter the member full name.' });
  }
  if (!ALLOWED_EDITORIAL_ROLES.has(role)) {
    return res.status(400).json({ error: 'Role must be Managing Editor or Associate Editor.' });
  }
  if (department.length < 2 || department.length > 100) {
    return res.status(400).json({ error: 'Please select or enter the department.' });
  }
  if (institution.length < 2 || institution.length > 150) {
    return res.status(400).json({ error: 'Please enter the institution name.' });
  }
  if (!email || !isValidEmail(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (!phone || !isValidPhone(phone)) {
    return res.status(400).json({ error: 'Please enter a valid phone number.' });
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashInviteToken(rawToken);
  let insertedInviteId = null;

  try {
    const [result] = await pool.execute(
      `INSERT INTO editorial_invitations
         (full_name, email, role, department, institution, phone, token_hash, status, expires_at)
       VALUES
         (?, ?, ?, ?, ?, ?, ?, 'pending', DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [fullName, email, role, department, institution, phone, tokenHash]
    );
    insertedInviteId = result.insertId;

    const baseUrl = `http://localhost:${PORT}`;
    const acceptUrl = `${baseUrl}/editorial-invite/respond?token=${encodeURIComponent(rawToken)}&action=accept`;
    const declineUrl = `${baseUrl}/editorial-invite/respond?token=${encodeURIComponent(rawToken)}&action=decline`;

    const fromName = (process.env.MAIL_FROM_NAME || 'The Campus Scholar').trim();
    const fromAddr = (process.env.MAIL_FROM_ADDRESS || process.env.SMTP_USER || '').trim();
    const replyTo = (process.env.MAIL_REPLY_TO || fromAddr).trim();
    const subjectPrefix = (process.env.MAIL_SUBJECT_PREFIX || '[The Campus Scholar]').trim();
    const signature = (
      process.env.MAIL_SIGNATURE ||
      'Editorial Office — The Campus Scholar, Madras Christian College'
    ).trim();

    const transporter = createMailTransporter();
    await transporter.sendMail({
      from: `"${fromName.replace(/"/g, '')}" <${fromAddr}>`,
      replyTo,
      to: email,
      subject: `${subjectPrefix} Invitation to Join as ${role}`,
      text: [
        `Dear ${fullName},`,
        '',
        `You have been invited to join the Editorial Team of The Campus Scholar (Madras Christian College) as ${role}.`,
        `Department: ${department}`,
        `Institution: ${institution}`,
        '',
        `Accept Invitation (creates your login email & unique auto-generated password):`,
        acceptUrl,
        '',
        `Decline Invitation:`,
        declineUrl,
        '',
        'This invitation link will expire in 7 days.',
        '',
        signature,
      ].join('\n'),
      html: `
        <div style="margin:0;padding:24px;background:#F8F7F3;font-family:Arial,Helvetica,sans-serif;color:#222222;">
          <div style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E1D8;border-radius:10px;overflow:hidden;">
            <div style="background:#0B2545;padding:22px 28px;color:#FFFFFF;">
              <div style="font-size:20px;font-weight:700;">The Campus Scholar</div>
              <div style="font-size:12px;color:#D8E2EE;margin-top:3px;">Madras Christian College &middot; Editorial Board Invitation</div>
            </div>
            <div style="padding:28px;">
              <p style="margin:0 0 14px;font-size:15px;">Dear <strong>${escapeHtml(fullName)}</strong>,</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#444444;">
                You have been invited to join the <strong>Editorial Team</strong> of <strong>The Campus Scholar</strong> as
                <strong>${escapeHtml(role)}</strong>.
              </p>
              <table style="width:100%;border-collapse:collapse;background:#F8F7F3;border:1px solid #E5E1D8;border-radius:6px;margin:0 0 22px;font-size:13px;">
                <tr>
                  <td style="padding:10px 14px;color:#525B66;width:34%;">Role</td>
                  <td style="padding:10px 14px;color:#0B2545;font-weight:700;">${escapeHtml(role)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;color:#525B66;border-top:1px solid #E5E1D8;">Department</td>
                  <td style="padding:10px 14px;color:#0B2545;border-top:1px solid #E5E1D8;">${escapeHtml(department)}</td>
                </tr>
                <tr>
                  <td style="padding:10px 14px;color:#525B66;border-top:1px solid #E5E1D8;">Institution</td>
                  <td style="padding:10px 14px;color:#0B2545;border-top:1px solid #E5E1D8;">${escapeHtml(institution)}</td>
                </tr>
              </table>
              <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#444444;">
                Click <strong>Accept Invitation</strong> below to confirm your role and immediately receive your login email and unique auto-generated password.
              </p>
              <div style="text-align:center;margin:24px 0;">
                <a href="${acceptUrl}" style="display:inline-block;padding:12px 24px;margin:0 8px 10px 0;border-radius:6px;background:#E0A526;color:#0B2545;font-weight:700;text-decoration:none;font-size:14px;">Accept Invitation</a>
                <a href="${declineUrl}" style="display:inline-block;padding:12px 24px;margin:0 0 10px 0;border-radius:6px;background:#FFFFFF;color:#B42318;border:1.5px solid #FECDCA;font-weight:700;text-decoration:none;font-size:14px;">Decline</a>
              </div>
              <p style="margin:18px 0 0;font-size:12px;color:#737D89;border-top:1px solid #ECE9E1;padding-top:14px;">
                This invitation link is valid for 7 days and can be used only once.<br />
                ${escapeHtml(signature)}
              </p>
            </div>
          </div>
        </div>
      `,
    });

    return res.status(201).json({
      ok: true,
      message: `Invitation email sent to ${email}.`,
      invitation: {
        invite_id: insertedInviteId,
        full_name: fullName,
        email,
        role,
        department,
        institution,
        phone,
        status: 'pending',
        created_at: new Date().toISOString(),
      },
    });
  } catch (err) {
    // Roll back DB record if sending the email failed
    if (insertedInviteId) {
      await pool
        .execute('DELETE FROM editorial_invitations WHERE invite_id = ?', [insertedInviteId])
        .catch(() => {});
    }
    console.error('Editorial invite error:', err);
    return res.status(500).json({
      error:
        err.message && err.message.includes('SMTP')
          ? err.message
          : `Failed to send invitation email: ${err.message || 'SMTP error'}`,
    });
  }
});

app.delete('/api/admin/editorial-invitations/:inviteId', async (req, res) => {
  setEmailCors(req, res);
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isLocalhostRequest(req)) {
    return res.status(403).json({ error: 'Allowed from localhost only.' });
  }

  const inviteId = Number(req.params.inviteId);
  if (!Number.isInteger(inviteId) || inviteId <= 0) {
    return res.status(400).json({ error: 'Invalid invitation ID.' });
  }

  try {
    await pool.execute('DELETE FROM editorial_invitations WHERE invite_id = ?', [inviteId]);
    return res.json({ ok: true });
  } catch (err) {
    console.error('Delete invitation error:', err);
    return res.status(500).json({ error: 'Unable to delete invitation.' });
  }
});

// Public Email Response Route: Accept (generates unique password & shows once) or Decline
app.get('/editorial-invite/respond', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const rawToken = String(req.query.token || '').trim();
  const action = String(req.query.action || '').trim().toLowerCase();

  if (!rawToken || (action !== 'accept' && action !== 'decline')) {
    return res
      .status(400)
      .send(
        renderInviteStatusPage({
          title: 'Invalid Link',
          heading: 'Invalid Invitation Link',
          message: 'This invitation link is incomplete or malformed.',
          tone: 'danger',
        })
      );
  }

  const tokenHash = hashInviteToken(rawToken);

  try {
    const [rows] = await pool.execute(
      `SELECT
         invite_id, full_name, email, role, department, institution, phone, status, expires_at
       FROM editorial_invitations
       WHERE token_hash = ?
       LIMIT 1`,
      [tokenHash]
    );

    if (rows.length === 0) {
      return res
        .status(404)
        .send(
          renderInviteStatusPage({
            title: 'Not Found',
            heading: 'Invitation Not Found',
            message: 'This invitation link could not be found or has been removed.',
            tone: 'danger',
          })
        );
    }

    const invite = rows[0];

    if (invite.status !== 'pending') {
      return res.send(
        renderInviteStatusPage({
          title: 'Already Responded',
          heading: `Invitation Already ${invite.status === 'accepted' ? 'Accepted' : 'Declined'}`,
          message:
            invite.status === 'accepted'
              ? 'This invitation was already accepted. For security, the auto-generated password is shown only once at the time of acceptance.'
              : 'This invitation has already been declined.',
          tone: invite.status === 'accepted' ? 'success' : 'info',
        })
      );
    }

    if (new Date(invite.expires_at).getTime() < Date.now()) {
      return res
        .status(410)
        .send(
          renderInviteStatusPage({
            title: 'Expired',
            heading: 'Invitation Expired',
            message:
              'This invitation link has expired. Please contact the editorial office to request a new invitation.',
            tone: 'danger',
          })
        );
    }

    if (action === 'decline') {
      const [declineResult] = await pool.execute(
        `UPDATE editorial_invitations
         SET status = 'declined', responded_at = NOW()
         WHERE invite_id = ? AND status = 'pending'`,
        [invite.invite_id]
      );

      if (declineResult.affectedRows === 0) {
        return res.send(
          renderInviteStatusPage({
            title: 'Already Responded',
            heading: 'Invitation Already Handled',
            message: 'This invitation has already been responded to.',
            tone: 'info',
          })
        );
      }

      return res.send(
        renderInviteStatusPage({
          title: 'Declined',
          heading: 'Invitation Declined',
          message: `Thank you for letting us know, ${invite.full_name}. Your invitation to join as ${invite.role} has been declined.`,
          tone: 'info',
        })
      );
    }

    // Accept: reject duplicate emails BEFORE creating a user, then insert & update in ONE transaction
    const dbRole = mapInviteRoleToDbRole(invite.role);
    const plainPassword = generateUniquePassword(12);
    const passwordHash = await bcrypt.hash(plainPassword, BCRYPT_ROUNDS);

    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      // Re-lock invitation row so simultaneous clicks cannot create two users
      const [lockedInvites] = await conn.execute(
        `SELECT status, expires_at
         FROM editorial_invitations
         WHERE invite_id = ?
         FOR UPDATE`,
        [invite.invite_id]
      );

      if (lockedInvites.length === 0 || lockedInvites[0].status !== 'pending') {
        await conn.rollback();
        return res.send(
          renderInviteStatusPage({
            title: 'Already Responded',
            heading: 'Invitation Already Accepted',
            message:
              'This invitation was already accepted. For security, the auto-generated password is shown only once at the time of acceptance.',
            tone: 'info',
          })
        );
      }

      if (new Date(lockedInvites[0].expires_at).getTime() < Date.now()) {
        await conn.rollback();
        return res.status(410).send(
          renderInviteStatusPage({
            title: 'Expired',
            heading: 'Invitation Expired',
            message:
              'This invitation link has expired. Please contact the editorial office to request a new invitation.',
            tone: 'danger',
          })
        );
      }

      // Check that the email does not already exist in users (never create duplicates)
      const [existingUsers] = await conn.execute(
        'SELECT user_id FROM users WHERE email = ? LIMIT 1',
        [invite.email]
      );

      if (existingUsers.length > 0) {
        await conn.rollback();
        return res.status(409).send(
          renderInviteStatusPage({
            title: 'Account Already Exists',
            heading: 'Email Already Registered',
            message: `An account with ${invite.email} already exists in the system. No duplicate account was created. Please contact the editorial office.`,
            tone: 'danger',
          })
        );
      }

      // Insert accepted editorial member into users with must_change_password = TRUE
      const [userInsert] = await conn.execute(
        `INSERT INTO users
           (full_name, email, password_hash, role, phone, department, institution, is_active, email_verified, must_change_password)
         VALUES
           (?, ?, ?, ?, ?, ?, ?, TRUE, TRUE, TRUE)`,
        [
          invite.full_name,
          invite.email,
          passwordHash,
          dbRole,
          invite.phone,
          invite.department,
          invite.institution,
        ]
      );
      const userId = userInsert.insertId;

      // Link the accepted invitation to the newly created user
      await conn.execute(
        `UPDATE editorial_invitations
         SET status = 'accepted', user_id = ?, responded_at = NOW()
         WHERE invite_id = ?`,
        [userId, invite.invite_id]
      );

      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      if (txErr && txErr.code === 'ER_DUP_ENTRY') {
        return res.status(409).send(
          renderInviteStatusPage({
            title: 'Account Already Exists',
            heading: 'Email Already Registered',
            message: `An account with ${invite.email} already exists. No duplicate account was created.`,
            tone: 'danger',
          })
        );
      }
      throw txErr;
    } finally {
      conn.release();
    }

    return res.send(
      renderInviteStatusPage({
        title: 'Accepted',
        heading: `Welcome, ${invite.full_name}!`,
        message: `You have accepted the invitation to join The Campus Scholar as ${invite.role}. Use the credentials below to sign in.`,
        tone: 'success',
        credentials: {
          email: invite.email,
          password: plainPassword,
        },
      })
    );
  } catch (err) {
    console.error('Editorial invite respond error:', err);
    return res
      .status(500)
      .send(
        renderInviteStatusPage({
          title: 'Error',
          heading: 'Something Went Wrong',
          message: 'Unable to process your invitation response right now. Please try again later.',
          tone: 'danger',
        })
      );
  }
});

// ---------------------------------------------------------------------------
// Page Routes (GET)
// ---------------------------------------------------------------------------
app.get('/', (req, res) => {
  res.redirect(FRONTEND_URL);
});

app.get('/register', redirectIfAuthenticated, (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, 'register.html'));
});

app.get('/login', redirectIfAuthenticated, (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, 'login.html'));
});

app.get('/submit', requireAuth, (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(path.join(VIEWS_DIR, 'submit.html'));
});

app.get('/my-papers', requireAuth, (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(path.join(VIEWS_DIR, 'my-papers.html'));
});

// Change Password page & handler (enforced when must_change_password = TRUE)
app.get('/change-password', requireAuth, (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(path.join(VIEWS_DIR, 'change-password.html'));
});

app.post('/change-password', requireAuth, async (req, res) => {
  const currentPassword = String(req.body.current_password || '');
  const newPassword = String(req.body.new_password || '');
  const confirmPassword = String(req.body.confirm_password || '');

  if (!currentPassword) {
    const msg = 'Please enter your current password.';
    return wantsJson(req)
      ? res.status(400).json({ error: msg })
      : res.redirect(`/change-password?error=${encodeURIComponent(msg)}`);
  }
  if (newPassword.length < 8) {
    const msg = 'New password must be at least 8 characters long.';
    return wantsJson(req)
      ? res.status(400).json({ error: msg })
      : res.redirect(`/change-password?error=${encodeURIComponent(msg)}`);
  }
  if (newPassword.length > 128) {
    const msg = 'New password must not exceed 128 characters.';
    return wantsJson(req)
      ? res.status(400).json({ error: msg })
      : res.redirect(`/change-password?error=${encodeURIComponent(msg)}`);
  }
  if (newPassword !== confirmPassword) {
    const msg = 'New password and confirm password do not match.';
    return wantsJson(req)
      ? res.status(400).json({ error: msg })
      : res.redirect(`/change-password?error=${encodeURIComponent(msg)}`);
  }

  try {
    const [rows] = await pool.execute(
      'SELECT password_hash, role, must_change_password FROM users WHERE user_id = ? LIMIT 1',
      [req.session.user.user_id]
    );
    if (rows.length === 0) {
      return wantsJson(req)
        ? res.status(404).json({ error: 'User not found.' })
        : res.redirect('/login');
    }

    const currentValid = await bcrypt.compare(currentPassword, rows[0].password_hash);
    if (!currentValid) {
      const msg = 'Current password is incorrect.';
      return wantsJson(req)
        ? res.status(401).json({ error: msg })
        : res.redirect(`/change-password?error=${encodeURIComponent(msg)}`);
    }

    const sameAsOld = await bcrypt.compare(newPassword, rows[0].password_hash);
    if (sameAsOld) {
      const msg = 'New password must be different from your current password.';
      return wantsJson(req)
        ? res.status(400).json({ error: msg })
        : res.redirect(`/change-password?error=${encodeURIComponent(msg)}`);
    }

    const wasForced = Boolean(rows[0].must_change_password);
    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await pool.execute(
      'UPDATE users SET password_hash = ?, must_change_password = FALSE WHERE user_id = ?',
      [newHash, req.session.user.user_id]
    );

    // Keep reviewers table password hash in sync when a reviewer updates their password
    if (rows[0].role === 'reviewer') {
      await pool.execute(
        'UPDATE reviewers SET password_hash = ?, must_change_password = FALSE WHERE user_id = ? OR college_email = ?',
        [newHash, req.session.user.user_id, req.session.user.email]
      );
    }

    req.session.user.must_change_password = false;
    const redirectTarget = getPostLoginRedirect(
      { role: rows[0].role, must_change_password: false },
      '/submit'
    );

    return req.session.save(() =>
      wantsJson(req)
        ? res.json({
            ok: true,
            forcedChange: wasForced,
            message: 'Password updated successfully in the database.',
            redirect: redirectTarget,
          })
        : res.redirect(wasForced ? redirectTarget : '/change-password?updated=1')
    );
  } catch (err) {
    console.error('Change password error:', err);
    const msg = 'Unable to update your password right now.';
    return wantsJson(req)
      ? res.status(500).json({ error: msg })
      : res.redirect(`/change-password?error=${encodeURIComponent(msg)}`);
  }
});

// Simple Editor Dashboard placeholder (managing_editor / associate_editor only)
app.get('/editor-dashboard', requireAuth, (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const role = req.session.user.role;
  if (role !== 'managing_editor' && role !== 'associate_editor' && role !== 'editor') {
    return res.redirect('/submit');
  }
  return res.sendFile(path.join(VIEWS_DIR, 'editor-dashboard.html'));
});

// Managing Editor Publish Screen
app.get('/editor/publish/:paperId', requireAuth, (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!req.session || !req.session.user || req.session.user.role !== 'managing_editor') {
    return res.redirect('/editor-dashboard');
  }
  return res.sendFile(path.join(VIEWS_DIR, 'publish-paper.html'));
});

// Published Paper View Page (Publicly visible for published papers; unpublished remain 404/private)
app.get('/published/:paperId', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).send('Invalid paper ID.');
  }
  try {
    const [[paper]] = await pool.execute(
      `SELECT p.*,
              u.full_name AS author_name,
              u.department AS author_department,
              u.institution AS author_institution,
              approver.full_name AS approved_by_name,
              publisher.full_name AS published_by_name
       FROM papers p
       INNER JOIN users u ON u.user_id = p.submitted_by
       LEFT JOIN users approver ON approver.user_id = p.approved_by
       LEFT JOIN users publisher ON publisher.user_id = p.published_by
       WHERE p.paper_id = ? AND p.current_status = 'published'
       LIMIT 1`,
      [paperId]
    );
    if (!paper) {
      return res.status(404).send('Published paper not found.');
    }
    const currentUser = req.session && req.session.user ? req.session.user : null;
    return res.send(renderPublishedArticleHtml(paper, currentUser, FRONTEND_URL));
  } catch (err) {
    console.error('Published paper page error:', err);
    return res.status(500).send('Unable to load published article right now.');
  }
});

// ---------------------------------------------------------------------------
// Session Info API (for dynamic header across all pages)
// ---------------------------------------------------------------------------
app.get('/api/me', (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const user = req.session && req.session.user;
  if (!user || !user.user_id) {
    return res.json({ loggedIn: false, user: null });
  }
  return res.json({
    loggedIn: true,
    user: {
      user_id: user.user_id,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      department: user.department,
      institution: user.institution,
      must_change_password: Boolean(user.must_change_password),
    },
  });
});

// ---------------------------------------------------------------------------
// POST /register — Author Registration
// ---------------------------------------------------------------------------
app.post('/register', async (req, res) => {
  const fullName = String(req.body.full_name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const confirmPassword = String(req.body.confirm_password || '');
  const phone = String(req.body.phone || '').trim();
  const department = String(req.body.department || '').trim();
  const institution = String(req.body.institution || '').trim();
  const orcidId = String(req.body.orcid_id || '').trim().toUpperCase();

  const errors = [];

  if (!fullName || fullName.length < 2 || fullName.length > 100) {
    errors.push('Full name is required (2 to 100 characters).');
  }
  if (!email || email.length > 150 || !isValidEmail(email)) {
    errors.push('Please enter a valid email address (max 150 characters).');
  }
  if (!password || password.length < 8) {
    errors.push('Password must be at least 8 characters long.');
  } else if (password.length > 128) {
    errors.push('Password must not exceed 128 characters.');
  }
  if (password !== confirmPassword) {
    errors.push('Password and confirm password do not match.');
  }
  if (phone && (phone.length > 15 || !isValidPhone(phone))) {
    errors.push('Phone number must be valid and at most 15 characters.');
  }
  if (!department || department.length < 2 || department.length > 100) {
    errors.push('Department is required (2 to 100 characters).');
  }
  if (!institution || institution.length < 2 || institution.length > 150) {
    errors.push('Institution is required (2 to 150 characters).');
  }
  if (orcidId && (orcidId.length > 30 || !isValidOrcid(orcidId))) {
    errors.push('ORCID ID must follow the format 0000-0000-0000-0000.');
  }

  if (errors.length > 0) {
    return wantsJson(req)
      ? res.status(400).json({ error: errors[0], errors })
      : res.redirect(`/register?error=${encodeURIComponent(errors[0])}`);
  }

  try {
    // Reject duplicate email
    const [existing] = await pool.execute(
      'SELECT user_id FROM users WHERE email = ? LIMIT 1',
      [email]
    );
    if (existing.length > 0) {
      const msg = 'An account with this email address is already registered.';
      return wantsJson(req)
        ? res.status(409).json({ error: msg })
        : res.redirect(`/register?error=${encodeURIComponent(msg)}`);
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    await pool.execute(
      `INSERT INTO users
         (full_name, email, password_hash, role, phone, department, institution, orcid_id, is_active, email_verified)
       VALUES
         (?, ?, ?, 'author', ?, ?, ?, ?, TRUE, FALSE)`,
      [
        fullName,
        email,
        passwordHash,
        phone || null,
        department,
        institution,
        orcidId || null,
      ]
    );

    const redirectUrl = '/login?registered=1';
    return wantsJson(req)
      ? res.status(201).json({
          ok: true,
          message: 'Registration successful! Please log in with your credentials.',
          redirect: redirectUrl,
        })
      : res.redirect(redirectUrl);
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      const msg = 'An account with this email address is already registered.';
      return wantsJson(req)
        ? res.status(409).json({ error: msg })
        : res.redirect(`/register?error=${encodeURIComponent(msg)}`);
    }
    console.error('Registration error:', err);
    const msg = 'Unable to create your account right now. Please try again.';
    return wantsJson(req)
      ? res.status(500).json({ error: msg })
      : res.redirect(`/register?error=${encodeURIComponent(msg)}`);
  }
});

// ---------------------------------------------------------------------------
// POST /login — Author Login
// ---------------------------------------------------------------------------
app.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');

  if (!email || !password || !isValidEmail(email)) {
    const msg = 'Please enter a valid email address and password.';
    return wantsJson(req)
      ? res.status(400).json({ error: msg })
      : res.redirect(`/login?error=${encodeURIComponent(msg)}`);
  }

  try {
    const [rows] = await pool.execute(
      `SELECT user_id, full_name, email, password_hash, role, department, institution, is_active, must_change_password
       FROM users
       WHERE email = ?
       LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      const msg = 'Invalid email address or password.';
      return wantsJson(req)
        ? res.status(401).json({ error: msg })
        : res.redirect(`/login?error=${encodeURIComponent(msg)}`);
    }

    const user = rows[0];
    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) {
      const msg = 'Invalid email address or password.';
      return wantsJson(req)
        ? res.status(401).json({ error: msg })
        : res.redirect(`/login?error=${encodeURIComponent(msg)}`);
    }

    if (!user.is_active) {
      const msg =
        'Your account has been disabled. Please contact the editorial office.';
      return wantsJson(req)
        ? res.status(403).json({ error: msg })
        : res.redirect(`/login?error=${encodeURIComponent(msg)}`);
    }

    // Regenerate session ID to prevent session fixation
    req.session.regenerate((regenErr) => {
      if (regenErr) {
        console.error('Session regenerate error:', regenErr);
        const msg = 'Unable to start your session. Please try again.';
        return wantsJson(req)
          ? res.status(500).json({ error: msg })
          : res.redirect(`/login?error=${encodeURIComponent(msg)}`);
      }

      const mustChangePassword = Boolean(user.must_change_password);
      req.session.user = {
        user_id: user.user_id,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        department: user.department,
        institution: user.institution,
        must_change_password: mustChangePassword,
      };

      const redirectTarget = getPostLoginRedirect({
        role: user.role,
        must_change_password: mustChangePassword,
      });

      req.session.save((saveErr) => {
        if (saveErr) {
          console.error('Session save error:', saveErr);
          const msg = 'Unable to save your session. Please try again.';
          return wantsJson(req)
            ? res.status(500).json({ error: msg })
            : res.redirect(`/login?error=${encodeURIComponent(msg)}`);
        }

        return wantsJson(req)
          ? res.json({
              ok: true,
              redirect: redirectTarget,
              user: {
                user_id: user.user_id,
                full_name: user.full_name,
                email: user.email,
                role: user.role,
                must_change_password: mustChangePassword,
              },
            })
          : res.redirect(redirectTarget);
      });
    });
  } catch (err) {
    console.error('Login error:', err);
    const msg = 'Unable to sign in right now. Please try again.';
    return wantsJson(req)
      ? res.status(500).json({ error: msg })
      : res.redirect(`/login?error=${encodeURIComponent(msg)}`);
  }
});

// ---------------------------------------------------------------------------
// POST /logout & GET /logout — Destroy Session
// ---------------------------------------------------------------------------
function performLogout(req, res) {
  destroySessionAndCookie(req, res, (err) => {
    if (err) {
      console.error('Logout error:', err);
    }
    const redirectUrl = `${FRONTEND_URL}/?logged_out=1`;
    if (wantsJson(req)) {
      return res.json({ ok: true, redirect: redirectUrl });
    }
    return res.redirect(redirectUrl);
  });
}

app.post('/logout', performLogout);
app.get('/logout', performLogout);

// ---------------------------------------------------------------------------
// POST /submit — Paper Submission (Authenticated Users Only)
// Note: requireAuth runs BEFORE multer so unauthenticated users cannot upload
// ---------------------------------------------------------------------------
app.post('/submit', requireAuth, handlePdfUpload, async (req, res) => {
  const uploadedFile = req.file;

  const title = String(req.body.title || '').trim();
  const abstract = String(req.body.abstract || '').trim();
  const keywords = String(req.body.keywords || '').trim();
  const subjectArea = String(req.body.subject_area || '').trim();

  const errors = [];

  if (!title || title.length < 3 || title.length > 300) {
    errors.push('Paper title is required (3 to 300 characters).');
  }
  if (!abstract || abstract.length < 20) {
    errors.push('Abstract is required (at least 20 characters).');
  } else if (abstract.length > 10000) {
    errors.push('Abstract is too long (maximum 10,000 characters).');
  }
  if (!keywords || keywords.length < 2 || keywords.length > 300) {
    errors.push('Keywords are required (2 to 300 characters).');
  }
  if (!subjectArea || !ALLOWED_SUBJECT_AREAS.includes(subjectArea)) {
    errors.push('Please select a valid subject area from the dropdown.');
  }
  if (!uploadedFile) {
    errors.push('Please upload your manuscript as a PDF file (max 10 MB).');
  }

  // Server-side content check: verify the uploaded file really begins with %PDF-
  if (uploadedFile && errors.length === 0) {
    const validPdf = await hasPdfMagicBytes(uploadedFile.path);
    if (!validPdf) {
      errors.push(
        'The uploaded file is not a valid PDF document. Please upload an authentic PDF file.'
      );
    }
  }

  if (errors.length > 0) {
    if (uploadedFile) await safeUnlink(uploadedFile.path);
    return wantsJson(req)
      ? res.status(400).json({ error: errors[0], errors })
      : res.redirect(`/submit?error=${encodeURIComponent(errors[0])}`);
  }

  const storedFilename = path.basename(uploadedFile.filename);
  const originalFilename = sanitizeOriginalFilename(uploadedFile.originalname);
  const submittedBy = req.session.user.user_id;

  try {
    const [result] = await pool.execute(
      `INSERT INTO papers
         (title, abstract, keywords, subject_area, submitted_by, file_path, original_filename, current_status, current_version)
       VALUES
         (?, ?, ?, ?, ?, ?, ?, 'submitted', 1)`,
      [
        title,
        abstract,
        keywords,
        subjectArea,
        submittedBy,
        storedFilename,
        originalFilename,
      ]
    );

    await pool.execute(
      `INSERT INTO paper_versions
         (paper_id, version_number, file_path, original_filename, change_summary, uploaded_by)
       VALUES (?, 1, ?, ?, 'Initial submission', ?)`,
      [result.insertId, storedFilename, originalFilename, submittedBy]
    );

    const successMessage =
      'Your paper has been submitted successfully with status "Submitted" (Version 1).';
    return wantsJson(req)
      ? res.status(201).json({
          ok: true,
          message: successMessage,
          paper: {
            paper_id: result.insertId,
            title,
            subject_area: subjectArea,
            original_filename: originalFilename,
            current_status: 'submitted',
            current_version: 1,
          },
        })
      : res.redirect('/submit?submitted=1');
  } catch (err) {
    await safeUnlink(uploadedFile.path);
    console.error('Paper submission DB error:', err);
    const msg = 'Unable to save your submission right now. Please try again.';
    return wantsJson(req)
      ? res.status(500).json({ error: msg })
      : res.redirect(`/submit?error=${encodeURIComponent(msg)}`);
  }
});

// ---------------------------------------------------------------------------
// GET /api/my-papers — Fetch ONLY Logged-in User's Papers
// ---------------------------------------------------------------------------
app.get('/api/my-papers', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const [rows] = await pool.execute(
      `SELECT
         p.paper_id,
         p.title,
         p.subject_area,
         p.original_filename,
         p.current_status,
         p.current_version,
         p.submitted_at,
         p.updated_at,
         (SELECT COUNT(*) FROM paper_comments c WHERE c.paper_id = p.paper_id) AS comment_count,
         (SELECT COUNT(*) FROM paper_comments c WHERE c.paper_id = p.paper_id AND c.status = 'open') AS open_comment_count,
         (SELECT COUNT(*) FROM paper_versions v WHERE v.paper_id = p.paper_id) AS version_count,
         (SELECT v.change_summary FROM paper_versions v WHERE v.paper_id = p.paper_id ORDER BY v.version_number DESC LIMIT 1) AS latest_version_summary
       FROM papers p
       WHERE p.submitted_by = ?
       ORDER BY p.submitted_at DESC, p.paper_id DESC`,
      [req.session.user.user_id]
    );

    return res.json({ papers: rows });
  } catch (err) {
    console.error('My papers query error:', err);
    return res.status(500).json({ error: 'Unable to load your papers right now.' });
  }
});

// ---------------------------------------------------------------------------
// GET /api/editor/papers — All Submitted Papers (Editors Only)
// ---------------------------------------------------------------------------
function isEditorRole(role) {
  return (
    role === 'managing_editor' ||
    role === 'associate_editor' ||
    role === 'editor' ||
    role === 'admin'
  );
}

app.get('/api/editor/papers', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');

  if (!isEditorRole(req.session.user.role)) {
    return res.status(403).json({ error: 'Editor access required.' });
  }

  try {
    const [rows] = await pool.execute(
      `SELECT
         p.paper_id,
         p.title,
         p.subject_area,
         p.keywords,
         p.original_filename,
         p.current_status,
         p.current_version,
         p.approved_version,
         p.approved_at,
         approver.full_name AS approved_by_name,
         p.published_version,
         p.published_at,
         publisher.full_name AS published_by_name,
         p.published_authors,
         p.published_volume,
         p.published_issue,
         p.submitted_at,
         p.updated_at,
         p.assigned_reviewer_id,
         p.review_deadline,
         p.review_assignment_status,
         p.assigned_at,
         r.name AS assigned_reviewer_name,
         r.college_email AS assigned_reviewer_email,
         r.department AS assigned_reviewer_department,
         r.specialization AS assigned_reviewer_specialization,
         u.full_name AS author_name,
         u.email AS author_email,
         u.department AS author_department,
         u.institution AS author_institution
       FROM papers p
       INNER JOIN users u ON u.user_id = p.submitted_by
       LEFT JOIN reviewers r ON r.id = p.assigned_reviewer_id
       LEFT JOIN users approver ON approver.user_id = p.approved_by
       LEFT JOIN users publisher ON publisher.user_id = p.published_by
       ORDER BY p.submitted_at DESC, p.paper_id DESC`
    );

    let notifications = [];
    if (req.session.user.role === 'managing_editor') {
      const [notifRows] = await pool.execute(
        `SELECT notification_id, paper_id, kind, title, message, is_read, created_at
         FROM editorial_notifications
         WHERE recipient_user_id = ? AND is_read = FALSE
         ORDER BY created_at DESC
         LIMIT 10`,
        [req.session.user.user_id]
      );
      notifications = notifRows;
    }

    return res.json({ papers: rows, notifications });
  } catch (err) {
    console.error('Editor papers query error:', err);
    return res.status(500).json({ error: 'Unable to load submitted papers right now.' });
  }
});

// ---------------------------------------------------------------------------
// Managing Editor Reviewers API (GET / POST /api/reviewers)
// Strictly restricted to logged-in users with role = 'managing_editor'
// ---------------------------------------------------------------------------
const ALLOWED_REVIEWER_DESIGNATIONS = new Set([
  'Professor',
  'Associate Professor',
  'Assistant Professor',
  'Other',
]);

function requireManagingEditor(req, res, next) {
  if (!req.session || !req.session.user || req.session.user.role !== 'managing_editor') {
    return res.status(403).json({
      error: 'Access denied. Only a logged-in Managing Editor can manage reviewers.',
    });
  }
  return next();
}

function isValidIndianMobile(phone) {
  return /^[6-9]\d{9}$/.test(phone);
}

app.get('/api/reviewers', requireAuth, requireManagingEditor, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    const [rows] = await pool.execute(
      `SELECT
         id,
         name,
         designation,
         department,
         specialization,
         college_email,
         phone,
         invitation_status,
         is_active,
         created_at,
         updated_at
       FROM reviewers
       ORDER BY created_at DESC, id DESC`
    );
    return res.json({ reviewers: rows });
  } catch (err) {
    console.error('Load reviewers error:', err);
    return res.status(500).json({ error: 'Unable to load reviewers right now.' });
  }
});

app.post('/api/reviewers', requireAuth, requireManagingEditor, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const body = req.body || {};

  const name = String(body.name || '').trim();
  const designation = String(body.designation || '').trim();
  const department = String(body.department || '').trim();
  const specialization = String(body.specialization || '').trim();
  const collegeEmail = String(body.college_email || '').trim().toLowerCase();
  const phone = String(body.phone || '').trim();

  if (!name || name.length < 2 || name.length > 120) {
    return res.status(400).json({
      error: 'Professor name is required (2 to 120 characters).',
      field: 'name',
    });
  }
  if (!designation || !ALLOWED_REVIEWER_DESIGNATIONS.has(designation)) {
    return res.status(400).json({
      error: 'Please select a valid designation.',
      field: 'designation',
    });
  }
  if (!department || department.length < 2 || department.length > 100) {
    return res.status(400).json({
      error: 'Please select a valid department.',
      field: 'department',
    });
  }
  if (!specialization || specialization.length < 2 || specialization.length > 200) {
    return res.status(400).json({
      error: 'Specialized in is required (2 to 200 characters).',
      field: 'specialization',
    });
  }
  if (!collegeEmail || collegeEmail.length > 150 || !isValidEmail(collegeEmail)) {
    return res.status(400).json({
      error: 'Please enter a valid college email address.',
      field: 'college_email',
    });
  }
  if (!phone || !isValidIndianMobile(phone)) {
    return res.status(400).json({
      error: 'Please enter a valid 10-digit Indian mobile number.',
      field: 'phone',
    });
  }

  try {
    const [existing] = await pool.execute(
      'SELECT id FROM reviewers WHERE college_email = ? LIMIT 1',
      [collegeEmail]
    );
    if (existing.length > 0) {
      return res.status(409).json({
        error: 'A reviewer with this email already exists',
        field: 'college_email',
      });
    }

    const [result] = await pool.execute(
      `INSERT INTO reviewers
         (name, designation, department, specialization, college_email, phone)
       VALUES
         (?, ?, ?, ?, ?, ?)`,
      [name, designation, department, specialization, collegeEmail, phone]
    );

    const [createdRows] = await pool.execute(
      `SELECT id, name, designation, department, specialization, college_email, phone, created_at, updated_at
       FROM reviewers
       WHERE id = ?
       LIMIT 1`,
      [result.insertId]
    );

    return res.status(201).json({
      ok: true,
      message: 'Reviewer added successfully.',
      reviewer: createdRows[0] || {
        id: result.insertId,
        name,
        designation,
        department,
        specialization,
        college_email: collegeEmail,
        phone,
      },
    });
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'A reviewer with this email already exists',
        field: 'college_email',
      });
    }
    console.error('Add reviewer error:', err);
    return res.status(500).json({ error: 'Unable to save reviewer right now.' });
  }
});

app.put('/api/reviewers/:id', requireAuth, requireManagingEditor, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const reviewerId = Number(req.params.id);
  if (!Number.isInteger(reviewerId) || reviewerId <= 0) {
    return res.status(400).json({ error: 'Invalid reviewer ID.' });
  }

  const body = req.body || {};
  const name = String(body.name || '').trim();
  const designation = String(body.designation || '').trim();
  const department = String(body.department || '').trim();
  const specialization = String(body.specialization || '').trim();
  const collegeEmail = String(body.college_email || '').trim().toLowerCase();
  const phone = String(body.phone || '').trim();

  if (!name || name.length < 2 || name.length > 120) {
    return res.status(400).json({
      error: 'Professor name is required (2 to 120 characters).',
      field: 'name',
    });
  }
  if (!designation || !ALLOWED_REVIEWER_DESIGNATIONS.has(designation)) {
    return res.status(400).json({
      error: 'Please select a valid designation.',
      field: 'designation',
    });
  }
  if (!department || department.length < 2 || department.length > 100) {
    return res.status(400).json({
      error: 'Please select a valid department.',
      field: 'department',
    });
  }
  if (!specialization || specialization.length < 2 || specialization.length > 200) {
    return res.status(400).json({
      error: 'Specialized in is required (2 to 200 characters).',
      field: 'specialization',
    });
  }
  if (!collegeEmail || collegeEmail.length > 150 || !isValidEmail(collegeEmail)) {
    return res.status(400).json({
      error: 'Please enter a valid college email address.',
      field: 'college_email',
    });
  }
  if (!phone || !isValidIndianMobile(phone)) {
    return res.status(400).json({
      error: 'Please enter a valid 10-digit Indian mobile number.',
      field: 'phone',
    });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [[current]] = await conn.execute(
      'SELECT id, user_id, college_email FROM reviewers WHERE id = ? LIMIT 1 FOR UPDATE',
      [reviewerId]
    );
    if (!current) {
      await conn.rollback();
      return res.status(404).json({ error: 'Reviewer not found.' });
    }

    const [dupRev] = await conn.execute(
      'SELECT id FROM reviewers WHERE college_email = ? AND id <> ? LIMIT 1',
      [collegeEmail, reviewerId]
    );
    if (dupRev.length > 0) {
      await conn.rollback();
      return res.status(409).json({
        error: 'A reviewer with this email already exists',
        field: 'college_email',
      });
    }

    if (current.user_id) {
      const [dupUser] = await conn.execute(
        'SELECT user_id FROM users WHERE email = ? AND user_id <> ? LIMIT 1',
        [collegeEmail, current.user_id]
      );
      if (dupUser.length > 0) {
        await conn.rollback();
        return res.status(409).json({
          error: 'Another account is already using this email address.',
          field: 'college_email',
        });
      }
    }

    await conn.execute(
      `UPDATE reviewers
       SET name = ?,
           designation = ?,
           department = ?,
           specialization = ?,
           college_email = ?,
           phone = ?
       WHERE id = ?`,
      [name, designation, department, specialization, collegeEmail, phone, reviewerId]
    );

    if (current.user_id) {
      await conn.execute(
        `UPDATE users
         SET full_name = ?,
             email = ?,
             phone = ?,
             department = ?
         WHERE user_id = ?`,
        [name, collegeEmail, phone, department, current.user_id]
      );
    }

    const [[updated]] = await conn.execute(
      `SELECT id, name, designation, department, specialization, college_email, phone, invitation_status, is_active, created_at, updated_at
       FROM reviewers
       WHERE id = ?
       LIMIT 1`,
      [reviewerId]
    );

    await conn.commit();
    return res.json({
      ok: true,
      message: 'Reviewer details updated successfully.',
      reviewer: updated,
    });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    if (err && err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({
        error: 'A reviewer with this email already exists',
        field: 'college_email',
      });
    }
    console.error('Update reviewer error:', err);
    return res.status(500).json({ error: 'Unable to update reviewer details right now.' });
  } finally {
    if (conn) conn.release();
  }
});

// ---------------------------------------------------------------------------
// Paper Reviewer Assignment (POST /api/papers/:paperId/assign-reviewer)
// + Public Accept/Decline Email Handler (GET /review-invite/respond)
// + Reviewer Dashboard (GET /reviewer-dashboard, /api/reviewer/papers)
// ---------------------------------------------------------------------------
async function ensureReviewAssignmentSchema() {
  async function addColIfMissing(table, col, def) {
    const [rows] = await pool.execute(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [table, col]
    );
    if (rows.length === 0) {
      await pool.execute(`ALTER TABLE \`${table}\` ADD COLUMN ${def}`);
    }
  }
  async function addFkIfMissing(table, name, sql) {
    const [rows] = await pool.execute(
      `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?`,
      [table, name]
    );
    if (rows.length === 0) {
      await pool.execute(sql);
    }
  }

  await addColIfMissing('reviewers', 'password_hash', 'password_hash VARCHAR(255) NULL AFTER phone');
  await addColIfMissing('reviewers', 'user_id', 'user_id INT NULL AFTER password_hash');
  await addColIfMissing('reviewers', 'is_active', 'is_active BOOLEAN NOT NULL DEFAULT TRUE AFTER user_id');
  await addColIfMissing('reviewers', 'must_change_password', 'must_change_password BOOLEAN NOT NULL DEFAULT TRUE AFTER is_active');
  await addColIfMissing(
    'reviewers',
    'invitation_status',
    "invitation_status ENUM('not_invited','pending','accepted','declined') NOT NULL DEFAULT 'not_invited' AFTER must_change_password"
  );
  await addFkIfMissing(
    'reviewers',
    'fk_reviewers_user',
    'ALTER TABLE reviewers ADD CONSTRAINT fk_reviewers_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE'
  );

  await addColIfMissing('papers', 'assigned_reviewer_id', 'assigned_reviewer_id INT UNSIGNED NULL AFTER submitted_by');
  await addColIfMissing('papers', 'review_deadline', 'review_deadline DATE NULL AFTER assigned_reviewer_id');
  await addColIfMissing(
    'papers',
    'review_assignment_status',
    "review_assignment_status ENUM('unassigned','pending','accepted','declined') NOT NULL DEFAULT 'unassigned' AFTER review_deadline"
  );
  await addColIfMissing('papers', 'review_token_hash', 'review_token_hash CHAR(64) NULL AFTER review_assignment_status');
  await addColIfMissing('papers', 'review_expires_at', 'review_expires_at DATETIME NULL AFTER review_token_hash');
  await addColIfMissing('papers', 'review_responded_at', 'review_responded_at DATETIME NULL AFTER review_expires_at');
  await addColIfMissing('papers', 'assigned_at', 'assigned_at DATETIME NULL AFTER review_responded_at');
  await addFkIfMissing(
    'papers',
    'fk_papers_assigned_reviewer',
    'ALTER TABLE papers ADD CONSTRAINT fk_papers_assigned_reviewer FOREIGN KEY (assigned_reviewer_id) REFERENCES reviewers(id) ON DELETE SET NULL ON UPDATE CASCADE'
  );
}

app.post('/api/papers/:paperId/assign-reviewer', requireAuth, requireManagingEditor, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  const reviewerId = Number((req.body && req.body.reviewer_id) || 0);
  const deadline = String((req.body && req.body.deadline) || '').trim();

  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }
  if (!Number.isInteger(reviewerId) || reviewerId <= 0) {
    return res.status(400).json({ error: 'Please select a valid reviewer.' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
    return res.status(400).json({ error: 'Please select a valid review deadline date.' });
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  if (deadline < todayStr) {
    return res.status(400).json({ error: 'Review deadline cannot be in the past.' });
  }

  try {
    const [paperRows] = await pool.execute(
      `SELECT paper_id, title, abstract, keywords, subject_area, current_version,
              assigned_reviewer_id, review_deadline, review_assignment_status,
              review_token_hash, review_expires_at, review_responded_at, assigned_at
       FROM papers
       WHERE paper_id = ?
       LIMIT 1`,
      [paperId]
    );
    if (paperRows.length === 0) {
      return res.status(404).json({ error: 'Paper not found.' });
    }

    const [revRows] = await pool.execute(
      `SELECT id, name, designation, department, specialization, college_email, invitation_status
       FROM reviewers
       WHERE id = ?
       LIMIT 1`,
      [reviewerId]
    );
    if (revRows.length === 0) {
      return res.status(404).json({ error: 'Reviewer not found.' });
    }

    const paper = paperRows[0];
    const reviewer = revRows[0];
    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashInviteToken(rawToken);

    await pool.execute(
      `UPDATE papers
       SET assigned_reviewer_id = ?,
           review_deadline = ?,
           review_assignment_status = 'pending',
           review_token_hash = ?,
           review_expires_at = DATE_ADD(NOW(), INTERVAL 14 DAY),
           review_responded_at = NULL,
           assigned_at = NOW()
       WHERE paper_id = ?`,
      [reviewerId, deadline, tokenHash, paperId]
    );

    if (reviewer.invitation_status !== 'accepted') {
      await pool.execute(
        "UPDATE reviewers SET invitation_status = 'pending' WHERE id = ?",
        [reviewerId]
      );
    }

    const baseUrl = `http://localhost:${PORT}`;
    const acceptUrl = `${baseUrl}/review-invite/respond?token=${encodeURIComponent(rawToken)}&action=accept`;
    const declineUrl = `${baseUrl}/review-invite/respond?token=${encodeURIComponent(rawToken)}&action=decline`;

    const formattedDeadline = new Date(`${deadline}T00:00:00`).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const abstractExcerpt =
      paper.abstract && paper.abstract.length > 420
        ? `${paper.abstract.slice(0, 420)}...`
        : paper.abstract || '—';

    const fromName = (process.env.MAIL_FROM_NAME || 'The Campus Scholar').trim();
    const fromAddr = (process.env.MAIL_FROM_ADDRESS || process.env.SMTP_USER || '').trim();
    const replyTo = (process.env.MAIL_REPLY_TO || fromAddr).trim();
    const subjectPrefix = (process.env.MAIL_SUBJECT_PREFIX || '[The Campus Scholar]').trim();
    const signature = (
      process.env.MAIL_SIGNATURE ||
      'Editorial Office — The Campus Scholar, Madras Christian College'
    ).trim();

    try {
      const transporter = createMailTransporter();
      await transporter.sendMail({
        from: `"${fromName.replace(/"/g, '')}" <${fromAddr}>`,
        replyTo,
        to: reviewer.college_email,
        subject: `${subjectPrefix} Peer Review Request: ${paper.title}`,
        text: [
          `Dear ${reviewer.name},`,
          '',
          `You have been invited to review a manuscript submitted to The Campus Scholar (Madras Christian College).`,
          '',
          `Paper Title: ${paper.title}`,
          `Subject Area: ${paper.subject_area || '—'}`,
          `Keywords: ${paper.keywords || '—'}`,
          `Version: v${paper.current_version || 1}`,
          `Review Deadline: ${formattedDeadline}`,
          '',
          `Abstract:`,
          abstractExcerpt,
          '',
          `Accept Assignment (and receive your reviewer login email & unique password):`,
          acceptUrl,
          '',
          `Decline Assignment:`,
          declineUrl,
          '',
          signature,
        ].join('\n'),
        html: `
          <div style="margin:0;padding:24px;background:#F8F7F3;font-family:Arial,Helvetica,sans-serif;color:#222222;">
            <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E5E1D8;border-radius:10px;overflow:hidden;">
              <div style="background:#0B2545;padding:22px 28px;color:#FFFFFF;">
                <div style="font-size:20px;font-weight:700;">The Campus Scholar</div>
                <div style="font-size:12px;color:#D8E2EE;margin-top:3px;">Madras Christian College &middot; Double-Blind Peer Review Request</div>
              </div>
              <div style="padding:28px;">
                <p style="margin:0 0 14px;font-size:15px;">Dear <strong>${escapeHtml(reviewer.name)}</strong>,</p>
                <p style="margin:0 0 18px;font-size:14px;line-height:1.65;color:#444444;">
                  You have been assigned to review a manuscript submitted to <strong>The Campus Scholar</strong>. Author details are hidden for double-blind peer review.
                </p>
                <table style="width:100%;border-collapse:collapse;background:#F8F7F3;border:1px solid #E5E1D8;border-radius:6px;margin:0 0 18px;font-size:13px;">
                  <tr>
                    <td style="padding:10px 14px;color:#525B66;width:30%;">Paper Title</td>
                    <td style="padding:10px 14px;color:#0B2545;font-weight:700;">${escapeHtml(paper.title)}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 14px;color:#525B66;border-top:1px solid #E5E1D8;">Subject Area</td>
                    <td style="padding:10px 14px;color:#0B2545;border-top:1px solid #E5E1D8;">${escapeHtml(paper.subject_area || '—')}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 14px;color:#525B66;border-top:1px solid #E5E1D8;">Keywords</td>
                    <td style="padding:10px 14px;color:#0B2545;border-top:1px solid #E5E1D8;">${escapeHtml(paper.keywords || '—')}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 14px;color:#525B66;border-top:1px solid #E5E1D8;">Review Deadline</td>
                    <td style="padding:10px 14px;color:#B42318;font-weight:700;border-top:1px solid #E5E1D8;">${escapeHtml(formattedDeadline)}</td>
                  </tr>
                </table>
                <div style="background:#FCFAF5;border-left:3px solid #1F5F99;padding:12px 14px;margin:0 0 22px;font-size:13px;line-height:1.6;color:#444444;">
                  <strong style="color:#0B2545;display:block;margin-bottom:4px;">Abstract</strong>
                  ${escapeHtml(abstractExcerpt)}
                </div>
                <div style="text-align:center;margin:24px 0;">
                  <a href="${acceptUrl}" style="display:inline-block;padding:12px 24px;margin:0 8px 10px 0;border-radius:6px;background:#E0A526;color:#0B2545;font-weight:700;text-decoration:none;font-size:14px;">Accept Assignment</a>
                  <a href="${declineUrl}" style="display:inline-block;padding:12px 24px;margin:0 0 10px 0;border-radius:6px;background:#FFFFFF;color:#B42318;border:1.5px solid #FECDCA;font-weight:700;text-decoration:none;font-size:14px;">Decline</a>
                </div>
                <p style="margin:18px 0 0;font-size:12px;color:#737D89;border-top:1px solid #ECE9E1;padding-top:14px;">
                  Accepting this assignment will confirm your review and display your reviewer login email and unique password.<br />
                  ${escapeHtml(signature)}
                </p>
              </div>
            </div>
          </div>
        `,
      });
    } catch (mailErr) {
      // Restore previous paper assignment if email sending fails
      await pool.execute(
        `UPDATE papers
         SET assigned_reviewer_id = ?,
             review_deadline = ?,
             review_assignment_status = ?,
             review_token_hash = ?,
             review_expires_at = ?,
             review_responded_at = ?,
             assigned_at = ?
         WHERE paper_id = ?`,
        [
          paper.assigned_reviewer_id,
          paper.review_deadline,
          paper.review_assignment_status,
          paper.review_token_hash,
          paper.review_expires_at,
          paper.review_responded_at,
          paper.assigned_at,
          paperId,
        ]
      ).catch(() => {});
      if (reviewer.invitation_status !== 'accepted') {
        await pool.execute('UPDATE reviewers SET invitation_status = ? WHERE id = ?', [
          reviewer.invitation_status,
          reviewerId,
        ]).catch(() => {});
      }
      console.error('Review assignment email error:', mailErr);
      return res.status(500).json({
        error: `Failed to send email to reviewer: ${mailErr.message || 'SMTP error'}`,
      });
    }

    return res.json({
      ok: true,
      message: `Review invitation sent to ${reviewer.name} (${reviewer.college_email}).`,
    });
  } catch (err) {
    console.error('Assign reviewer error:', err);
    return res.status(500).json({ error: 'Unable to assign reviewer right now.' });
  }
});

// Public Reviewer Accept / Decline Link Handler
app.get('/review-invite/respond', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const rawToken = String(req.query.token || '').trim();
  const action = String(req.query.action || '').trim().toLowerCase();

  if (!rawToken || (action !== 'accept' && action !== 'decline')) {
    return res.status(400).send(
      renderInviteStatusPage({
        title: 'Invalid Link',
        heading: 'Invalid Review Link',
        message: 'This review invitation link is incomplete or malformed.',
        tone: 'danger',
      })
    );
  }

  const tokenHash = hashInviteToken(rawToken);

  try {
    const [rows] = await pool.execute(
      `SELECT
         p.paper_id,
         p.title,
         p.review_deadline,
         p.review_assignment_status,
         p.review_expires_at,
         r.id AS reviewer_id,
         r.name AS reviewer_name,
         r.designation,
         r.department,
         r.specialization,
         r.college_email,
         r.phone,
         r.password_hash,
         r.user_id,
         r.invitation_status
       FROM papers p
       INNER JOIN reviewers r ON r.id = p.assigned_reviewer_id
       WHERE p.review_token_hash = ?
       LIMIT 1`,
      [tokenHash]
    );

    if (rows.length === 0) {
      return res.status(404).send(
        renderInviteStatusPage({
          title: 'Not Found',
          heading: 'Review Request Not Found',
          message: 'This review invitation link could not be found or has been reassigned.',
          tone: 'danger',
        })
      );
    }

    const row = rows[0];

    if (row.review_assignment_status !== 'pending') {
      return res.send(
        renderInviteStatusPage({
          title: 'Already Responded',
          heading: `Assignment Already ${row.review_assignment_status === 'accepted' ? 'Accepted' : 'Declined'}`,
          message:
            row.review_assignment_status === 'accepted'
              ? 'This review assignment was already accepted. For security, auto-generated passwords are shown only once when first created.'
              : 'This review assignment has already been declined.',
          tone: row.review_assignment_status === 'accepted' ? 'success' : 'info',
        })
      );
    }

    if (row.review_expires_at && new Date(row.review_expires_at).getTime() < Date.now()) {
      return res.status(410).send(
        renderInviteStatusPage({
          title: 'Expired',
          heading: 'Invitation Expired',
          message: 'This review invitation link has expired. Please contact the Managing Editor.',
          tone: 'danger',
        })
      );
    }

    if (action === 'decline') {
      await pool.execute(
        `UPDATE papers
         SET review_assignment_status = 'declined', review_responded_at = NOW()
         WHERE paper_id = ? AND review_assignment_status = 'pending'`,
        [row.paper_id]
      );
      if (row.invitation_status !== 'accepted') {
        await pool.execute(
          "UPDATE reviewers SET invitation_status = 'declined' WHERE id = ?",
          [row.reviewer_id]
        );
      }

      return res.send(
        renderInviteStatusPage({
          title: 'Declined',
          heading: 'Review Assignment Declined',
          message: `Thank you for letting us know, ${row.reviewer_name}. You have declined reviewing "${row.title}".`,
          tone: 'info',
        })
      );
    }

    // Accept inside ONE MySQL transaction
    const deadlineText = row.review_deadline
      ? new Date(row.review_deadline).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'long',
          year: 'numeric',
        })
      : 'As scheduled';

    let generatedCredentials = null;
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();

      const [locked] = await conn.execute(
        `SELECT review_assignment_status FROM papers WHERE paper_id = ? FOR UPDATE`,
        [row.paper_id]
      );
      if (locked.length === 0 || locked[0].review_assignment_status !== 'pending') {
        await conn.rollback();
        return res.send(
          renderInviteStatusPage({
            title: 'Already Responded',
            heading: 'Assignment Already Accepted',
            message: 'This review assignment has already been accepted.',
            tone: 'info',
          })
        );
      }

      // Generate & store password in reviewers (and linked users row) ONLY if not already created
      if (!row.password_hash) {
        const plainPassword = generateUniquePassword(12);
        const passwordHash = await bcrypt.hash(plainPassword, BCRYPT_ROUNDS);

        // Link/create matching users row so reviewer can sign in directly at /login
        const [existingUsers] = await conn.execute(
          'SELECT user_id FROM users WHERE email = ? LIMIT 1',
          [row.college_email]
        );
        let linkedUserId = null;
        if (existingUsers.length > 0) {
          linkedUserId = existingUsers[0].user_id;
          await conn.execute(
            `UPDATE users
             SET password_hash = ?, role = 'reviewer', phone = ?, department = ?,
                 is_active = TRUE, email_verified = TRUE, must_change_password = TRUE
             WHERE user_id = ?`,
            [passwordHash, row.phone, row.department, linkedUserId]
          );
        } else {
          const [uIns] = await conn.execute(
            `INSERT INTO users
               (full_name, email, password_hash, role, phone, department, institution, is_active, email_verified, must_change_password)
             VALUES
               (?, ?, ?, 'reviewer', ?, ?, 'Madras Christian College', TRUE, TRUE, TRUE)`,
            [row.reviewer_name, row.college_email, passwordHash, row.phone, row.department]
          );
          linkedUserId = uIns.insertId;
        }

        await conn.execute(
          `UPDATE reviewers
           SET password_hash = ?,
               user_id = ?,
               is_active = TRUE,
               must_change_password = TRUE,
               invitation_status = 'accepted'
           WHERE id = ?`,
          [passwordHash, linkedUserId, row.reviewer_id]
        );

        generatedCredentials = {
          email: row.college_email,
          password: plainPassword,
        };
      } else {
        await conn.execute(
          "UPDATE reviewers SET invitation_status = 'accepted' WHERE id = ?",
          [row.reviewer_id]
        );
      }

      await conn.execute(
        `UPDATE papers
         SET review_assignment_status = 'accepted',
             current_status = 'under_review',
             review_responded_at = NOW()
         WHERE paper_id = ?`,
        [row.paper_id]
      );

      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }

    return res.send(
      renderInviteStatusPage({
        title: 'Assignment Accepted',
        heading: `Thank you, ${row.reviewer_name}!`,
        message: generatedCredentials
          ? `You have accepted reviewing "${row.title}" (Deadline: ${deadlineText}). Use the credentials below to sign in and access your assigned manuscript.`
          : `You have accepted reviewing "${row.title}" (Deadline: ${deadlineText}). Sign in with your existing reviewer account to view the manuscript.`,
        tone: 'success',
        credentials: generatedCredentials,
      })
    );
  } catch (err) {
    console.error('Review invite respond error:', err);
    return res.status(500).send(
      renderInviteStatusPage({
        title: 'Error',
        heading: 'Something Went Wrong',
        message: 'Unable to process your review response right now. Please try again later.',
        tone: 'danger',
      })
    );
  }
});

// Reviewer Dashboard & Assigned Papers API
app.get('/reviewer-dashboard', requireAuth, (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.session.user.role !== 'reviewer') {
    return res.redirect('/submit');
  }
  return res.sendFile(path.join(VIEWS_DIR, 'reviewer-dashboard.html'));
});

app.get('/api/reviewer/papers', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.session.user.role !== 'reviewer') {
    return res.status(403).json({ error: 'Reviewer access required.' });
  }
  try {
    const [revRows] = await pool.execute(
      'SELECT id FROM reviewers WHERE user_id = ? OR college_email = ? LIMIT 1',
      [req.session.user.user_id, req.session.user.email]
    );
    if (revRows.length === 0) {
      return res.json({ papers: [] });
    }
    const [papers] = await pool.execute(
      `SELECT p.paper_id, p.title, p.subject_area, p.keywords, p.original_filename,
              p.current_status, p.current_version, p.approved_version, p.approved_at, p.published_at,
              p.editor_sendback_note, p.sent_back_at,
              p.review_deadline, p.review_assignment_status, p.assigned_at,
              (SELECT COUNT(*) FROM paper_comments c WHERE c.paper_id = p.paper_id) AS comment_count,
              (SELECT COUNT(*) FROM paper_comments c WHERE c.paper_id = p.paper_id AND c.status = 'open') AS open_comment_count,
              (SELECT COUNT(*) FROM paper_comments c WHERE c.paper_id = p.paper_id AND c.status <> 'resolved') AS unresolved_comment_count,
              (SELECT COUNT(*) FROM paper_versions v WHERE v.paper_id = p.paper_id) AS version_count,
              (SELECT v.change_summary FROM paper_versions v WHERE v.paper_id = p.paper_id ORDER BY v.version_number DESC LIMIT 1) AS latest_version_summary,
              (SELECT v.uploaded_at FROM paper_versions v WHERE v.paper_id = p.paper_id ORDER BY v.version_number DESC LIMIT 1) AS latest_version_at
       FROM papers p
       WHERE p.assigned_reviewer_id = ? AND p.review_assignment_status = 'accepted'
       ORDER BY p.assigned_at DESC, p.paper_id DESC`,
      [revRows[0].id]
    );
    return res.json({ papers });
  } catch (err) {
    console.error('Reviewer papers error:', err);
    return res.status(500).json({ error: 'Unable to load assigned papers.' });
  }
});

// ---------------------------------------------------------------------------
// PDF Comparison Engine & API (POST /api/compare-pdfs)
// Compares two PDFs (uploaded files or an authorized assigned paper + upload)
// using SHA-256 exact match + text Cosine, n-gram phrase & Jaccard similarity
// ---------------------------------------------------------------------------
const compareUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: 2,
  },
  fileFilter(req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (ext !== '.pdf' && file.mimetype !== 'application/pdf') {
      return cb(new Error('Only PDF files are allowed for comparison.'));
    }
    return cb(null, true);
  },
});

function handleCompareUpload(req, res, next) {
  compareUpload.fields([
    { name: 'pdf_a', maxCount: 1 },
    { name: 'pdf_b', maxCount: 1 },
  ])(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Each PDF must be 10 MB or smaller.' });
      }
      return res.status(400).json({ error: 'Please upload at most two valid PDF files.' });
    }
    return res.status(400).json({ error: err.message || 'Invalid PDF upload.' });
  });
}

function isPdfMagicBuffer(buf) {
  return (
    Buffer.isBuffer(buf) &&
    buf.length >= 5 &&
    buf.subarray(0, 5).toString('latin1') === '%PDF-'
  );
}

function tokenizePdfText(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function buildNgramSet(words, n) {
  const set = new Set();
  if (words.length < n) return set;
  for (let i = 0; i <= words.length - n; i += 1) {
    set.add(words.slice(i, i + n).join(' '));
  }
  return set;
}

function jaccardPercent(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return { percent: 0, shared: 0 };
  let shared = 0;
  const smaller = setA.size <= setB.size ? setA : setB;
  const larger = setA.size <= setB.size ? setB : setA;
  for (const item of smaller) {
    if (larger.has(item)) shared += 1;
  }
  const union = setA.size + setB.size - shared;
  return {
    percent: union > 0 ? (shared / union) * 100 : 0,
    shared,
  };
}

function cosinePercent(wordsA, wordsB) {
  if (wordsA.length === 0 || wordsB.length === 0) return 0;
  const freqA = new Map();
  const freqB = new Map();
  for (const w of wordsA) freqA.set(w, (freqA.get(w) || 0) + 1);
  for (const w of wordsB) freqB.set(w, (freqB.get(w) || 0) + 1);

  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (const [word, countA] of freqA.entries()) {
    magA += countA * countA;
    const countB = freqB.get(word);
    if (countB) dot += countA * countB;
  }
  for (const countB of freqB.values()) {
    magB += countB * countB;
  }
  if (magA === 0 || magB === 0) return 0;
  return (dot / (Math.sqrt(magA) * Math.sqrt(magB))) * 100;
}

function roundPct(val) {
  const clamped = Math.max(0, Math.min(100, Number(val) || 0));
  return Math.round(clamped * 10) / 10;
}

async function extractPdfMetrics(buffer) {
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const parser = new PDFParse({ data: buffer });
  let pages = 0;
  let rawText = '';
  try {
    const parsed = await parser.getText();
    pages = Number(parsed && parsed.total) || 0;
    rawText = String((parsed && parsed.text) || '');
  } finally {
    await parser.destroy().catch(() => {});
  }
  const words = tokenizePdfText(rawText);
  return {
    sha256,
    sizeBytes: buffer.length,
    pages,
    words,
    normalizedText: words.join(' '),
  };
}

function computePdfComparison(docA, docB) {
  const exactMatch = docA.sha256 === docB.sha256;
  const vocabA = new Set(docA.words);
  const vocabB = new Set(docB.words);
  const phraseSize = Math.min(docA.words.length, docB.words.length) >= 12 ? 5 : 3;

  if (exactMatch) {
    const phraseSet = buildNgramSet(docA.words, phraseSize);
    return {
      exactMatch: true,
      identicalText: true,
      textExtracted: docA.words.length > 0,
      overallSimilarity: 100,
      verdict: 'Identical Files',
      verdictTone: 'identical',
      note: 'Both PDFs are an exact byte-for-byte match.',
      phraseWindow: phraseSize,
      breakdown: {
        cosineSimilarity: 100,
        phraseSimilarity: 100,
        vocabularySimilarity: 100,
        sharedWords: vocabA.size,
        sharedPhrases: phraseSet.size,
      },
    };
  }

  if (docA.words.length === 0 || docB.words.length === 0) {
    return {
      exactMatch: false,
      identicalText: false,
      textExtracted: false,
      overallSimilarity: 0,
      verdict: 'Text Could Not Be Extracted',
      verdictTone: 'unreadable',
      note: 'The two PDF files are not byte-identical, and one or both appear to be scanned or image-only PDFs with no extractable text to compare.',
      phraseWindow: phraseSize,
      breakdown: {
        cosineSimilarity: 0,
        phraseSimilarity: 0,
        vocabularySimilarity: 0,
        sharedWords: 0,
        sharedPhrases: 0,
      },
    };
  }

  const identicalText = docA.normalizedText === docB.normalizedText;
  const cosine = identicalText ? 100 : cosinePercent(docA.words, docB.words);
  const vocab = jaccardPercent(vocabA, vocabB);
  const phrasesA = buildNgramSet(docA.words, phraseSize);
  const phrasesB = buildNgramSet(docB.words, phraseSize);
  const hasPhrases = phrasesA.size > 0 && phrasesB.size > 0;
  const phrases = hasPhrases
    ? jaccardPercent(phrasesA, phrasesB)
    : { percent: vocab.percent, shared: 0 };

  const rawOverall = identicalText
    ? 100
    : hasPhrases
      ? cosine * 0.45 + phrases.percent * 0.35 + vocab.percent * 0.2
      : cosine * 0.65 + vocab.percent * 0.35;
  const overall = roundPct(rawOverall);

  let verdict = 'Low Similarity — Different Papers';
  let verdictTone = 'low';
  if (identicalText) {
    verdict = 'Identical Content (Same Text)';
    verdictTone = 'identical';
  } else if (overall >= 85) {
    verdict = 'Very High Similarity — Likely Same Paper';
    verdictTone = 'high';
  } else if (overall >= 60) {
    verdict = 'High Similarity';
    verdictTone = 'moderate_high';
  } else if (overall >= 30) {
    verdict = 'Moderate Similarity';
    verdictTone = 'moderate';
  }

  return {
    exactMatch: false,
    identicalText,
    textExtracted: true,
    overallSimilarity: overall,
    verdict,
    verdictTone,
    note: identicalText
      ? 'The file bytes differ (e.g., different metadata or export), but the extracted text is 100% identical.'
      : null,
    phraseWindow: phraseSize,
    breakdown: {
      cosineSimilarity: roundPct(cosine),
      phraseSimilarity: roundPct(phrases.percent),
      vocabularySimilarity: roundPct(vocab.percent),
      sharedWords: vocab.shared,
      sharedPhrases: phrases.shared,
    },
  };
}

app.post('/api/compare-pdfs', requireAuth, handleCompareUpload, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const role = req.session.user.role;
  const allowedCompareRoles = new Set([
    'reviewer',
    'managing_editor',
    'associate_editor',
    'editor',
    'admin',
  ]);
  if (!allowedCompareRoles.has(role)) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  const uploadedA = req.files && req.files.pdf_a && req.files.pdf_a[0];
  const uploadedB = req.files && req.files.pdf_b && req.files.pdf_b[0];
  const paperIdA = Number((req.body && req.body.paper_id_a) || 0);

  if (!uploadedA && (!Number.isInteger(paperIdA) || paperIdA <= 0)) {
    return res.status(400).json({
      error: 'Please upload PDF Document 1 (or choose an assigned paper).',
    });
  }
  if (!uploadedB) {
    return res.status(400).json({
      error: 'Please upload PDF Document 2 to compare.',
    });
  }

  try {
    let bufferA = null;
    let nameA = 'Document 1.pdf';

    if (uploadedA) {
      if (!isPdfMagicBuffer(uploadedA.buffer)) {
        return res.status(400).json({ error: 'PDF Document 1 is not a valid PDF file.' });
      }
      bufferA = uploadedA.buffer;
      nameA = path.basename(String(uploadedA.originalname || 'Document 1.pdf'));
    } else {
      let rows = [];
      if (isEditorRole(role)) {
        [rows] = await pool.execute(
          'SELECT paper_id, title, file_path, original_filename FROM papers WHERE paper_id = ? LIMIT 1',
          [paperIdA]
        );
      } else {
        [rows] = await pool.execute(
          `SELECT p.paper_id, p.title, p.file_path, p.original_filename
           FROM papers p
           INNER JOIN reviewers r ON r.id = p.assigned_reviewer_id
           WHERE p.paper_id = ? AND p.review_assignment_status = 'accepted'
             AND (r.user_id = ? OR r.college_email = ?)
           LIMIT 1`,
          [paperIdA, req.session.user.user_id, req.session.user.email]
        );
      }
      if (rows.length === 0) {
        return res.status(404).json({ error: 'Selected assigned paper was not found.' });
      }
      const paper = rows[0];
      const safeStoredName = path.basename(String(paper.file_path || ''));
      const resolvedPath = path.resolve(UPLOADS_DIR, safeStoredName);
      if (!safeStoredName || !resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
        return res.status(403).json({ error: 'Access denied to selected paper file.' });
      }
      try {
        bufferA = await fsp.readFile(resolvedPath);
      } catch {
        return res.status(404).json({ error: 'The selected paper PDF is missing on the server.' });
      }
      if (!isPdfMagicBuffer(bufferA)) {
        return res.status(400).json({ error: 'The selected paper file is not a valid PDF.' });
      }
      nameA = paper.original_filename || paper.title || `paper-${paper.paper_id}.pdf`;
    }

    if (!isPdfMagicBuffer(uploadedB.buffer)) {
      return res.status(400).json({ error: 'PDF Document 2 is not a valid PDF file.' });
    }
    const bufferB = uploadedB.buffer;
    const nameB = path.basename(String(uploadedB.originalname || 'Document 2.pdf'));

    const [docA, docB] = await Promise.all([
      extractPdfMetrics(bufferA),
      extractPdfMetrics(bufferB),
    ]);

    const result = computePdfComparison(docA, docB);
    return res.json({
      ...result,
      fileA: {
        name: nameA,
        sizeBytes: docA.sizeBytes,
        pages: docA.pages,
        wordCount: docA.words.length,
      },
      fileB: {
        name: nameB,
        sizeBytes: docB.sizeBytes,
        pages: docB.pages,
        wordCount: docB.words.length,
      },
    });
  } catch (err) {
    console.error('Compare PDFs error:', err);
    return res.status(500).json({
      error: 'Unable to compare these PDF files. Please make sure neither PDF is encrypted or corrupted.',
    });
  }
});

// ---------------------------------------------------------------------------
// PDF Summarizer Engine & API (GET /api/papers/:paperId/summarize)
// Double-blind: never exposes author identity. Works offline with zero API keys.
// ---------------------------------------------------------------------------
const SUMMARY_STOPWORDS = new Set([
  'the','and','for','that','this','with','from','are','was','were','been','being',
  'have','has','had','does','did','will','would','could','should','may','might',
  'shall','can','not','but','its','they','them','their','there','these','those',
  'what','which','who','whom','whose','where','when','why','how','all','any',
  'both','each','few','more','most','other','some','such','into','over','after',
  'before','between','under','again','further','then','once','here','only','own',
  'same','than','too','very','just','also','about','above','below','through',
  'during','while','upon','within','without','along','across','behind','beyond',
  'per','via','using','used','use','based','one','two','three','four','five',
  'new','page','table','figure','section','www','http','https','com','org','edu',
  'pdf','yes','your','you','our','his','her','she','him','out','off','now','get',
  'make','like','many','well','even','much','must','need','still','take','want',
  'way','see','put','end','does','got','let','set','run','day','way','etc','e.g',
]);

const SUMMARY_CUES = [
  'abstract','objective','purpose','propose','proposed','method','methodology',
  'approach','result','results','finding','findings','conclude','conclusion',
  'demonstrate','significant','framework','model','evaluate','analysis','study',
  'research','overview','summary','practical','checklist','collecting','information',
  'requirement','requirements','aim','goal','key','important','effective','improve',
];

function cleanPdfTextForSummary(raw) {
  return String(raw || '')
    .replace(/\r/g, '\n')
    .replace(/(\w)-\n(\w)/g, '$1$2')
    .replace(/^\s*\d+\s*\/\s*\d+\s*$/gm, ' ')
    .replace(/^\s*page\s+\d+(?:\s+of\s+\d+)?\s*$/gim, ' ')
    .replace(/\.{4,}/g, ' ')
    .replace(/[•●■▪◦◆▸►✓✔☑☐]/g, '. ')
    .replace(/[\t ]+/g, ' ')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n+/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .replace(/\.{2,}/g, '.')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function splitCleanSentences(text) {
  const rawParts = String(text || '').split(/(?<=[.!?])\s+/);
  const seen = new Set();
  const sentences = [];
  for (const part of rawParts) {
    const s = part.replace(/^[\s\-–—:|]+/, '').replace(/\s+/g, ' ').trim();
    if (s.length < 38 || s.length > 320) continue;
    const words = tokenizePdfText(s).filter((w) => w.length >= 2);
    if (words.length < 7) continue;
    // Skip lines dominated by symbols/numbers or URLs/emails
    const alphaChars = (s.match(/[a-zA-Z]/g) || []).length;
    if (alphaChars / s.length < 0.62) continue;
    if (/https?:\/\/|@/.test(s) && words.length < 12) continue;
    const norm = s.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    sentences.push({ text: s, words });
  }
  return sentences;
}

function buildExtractiveSummary(rawText, storedAbstract, storedKeywords) {
  const cleaned = cleanPdfTextForSummary(rawText);
  const allWords = tokenizePdfText(cleaned);
  const wordCount = allWords.length;

  // Build document word frequencies excluding stopwords
  const freq = new Map();
  for (const w of allWords) {
    if (w.length < 3 || /^\d+$/.test(w) || SUMMARY_STOPWORDS.has(w)) continue;
    freq.set(w, (freq.get(w) || 0) + 1);
  }

  const maxFreq = Math.max(1, ...freq.values(), 1);

  // Extract top keywords from document + stored keywords
  const keywordCandidates = Array.from(freq.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([word]) => word);

  const storedKwList = String(storedKeywords || '')
    .split(/[,;]+/)
    .map((k) => k.trim())
    .filter(Boolean);
  const keywordSet = new Set();
  const keywords = [];
  for (const k of [...storedKwList, ...keywordCandidates]) {
    const norm = k.toLowerCase();
    if (!keywordSet.has(norm) && keywords.length < 8) {
      keywordSet.add(norm);
      keywords.push(k);
    }
  }

  const sentences = splitCleanSentences(cleaned);
  if (sentences.length === 0) {
    const abs = String(storedAbstract || '').trim();
    return {
      shortNote: abs || 'No readable text could be extracted from this PDF. It may be a scanned or image-only document.',
      highlights: abs ? [abs] : [],
      keywords,
      wordCount,
      readingMinutes: Math.max(1, Math.round(wordCount / 200)),
      usedAbstractFallback: true,
    };
  }

  // Score sentences
  const scored = sentences.map((sent, idx) => {
    const meaningful = sent.words.filter((w) => w.length >= 3 && !SUMMARY_STOPWORDS.has(w));
    let tfScore = 0;
    for (const w of meaningful) {
      tfScore += (freq.get(w) || 0) / maxFreq;
    }
    let score = tfScore / Math.sqrt(Math.max(sent.words.length, 4));

    // Cue word boost
    const lowerSet = new Set(sent.words);
    let cueHits = 0;
    for (const cue of SUMMARY_CUES) {
      if (lowerSet.has(cue)) cueHits += 1;
    }
    score += Math.min(cueHits, 3) * 0.14;

    // Position boost (intro & conclusion)
    const relPos = idx / Math.max(1, sentences.length - 1);
    if (idx === 0 || relPos <= 0.18) score += 0.28;
    else if (relPos >= 0.82) score += 0.18;

    // Penalize noisy all-caps headings or references
    const upperChars = (sent.text.match(/[A-Z]/g) || []).length;
    if (upperChars / Math.max(1, sent.text.length) > 0.45) score *= 0.45;
    if (/^\s*(references|bibliography|acknowledg)/i.test(sent.text)) score *= 0.2;

    return { idx, text: sent.text, words: new Set(meaningful), score };
  });

  scored.sort((a, b) => b.score - a.score);

  // Pick up to 5 diverse high-scoring sentences
  const targetCount = Math.min(5, Math.max(2, Math.min(sentences.length, 5)));
  const selected = [];
  for (const cand of scored) {
    if (selected.length >= targetCount) break;
    let tooSimilar = false;
    for (const chosen of selected) {
      const overlap = jaccardPercent(cand.words, chosen.words).percent;
      if (overlap > 52) {
        tooSimilar = true;
        break;
      }
    }
    if (!tooSimilar) selected.push(cand);
  }

  // Restore original reading order
  selected.sort((a, b) => a.idx - b.idx);
  const highlights = selected.map((s) => (/[.!?]$/.test(s.text) ? s.text : `${s.text}.`));
  const shortNote = highlights.slice(0, 3).join(' ');

  return {
    shortNote,
    highlights,
    keywords,
    wordCount,
    readingMinutes: Math.max(1, Math.round(wordCount / 200)),
    usedAbstractFallback: false,
  };
}

async function summarizeWithGemini({ title, subjectArea, abstract, rawText }) {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;

  const model = String(process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  const excerpt = String(rawText || '').trim().slice(0, 40000);
  if (!excerpt && !String(abstract || '').trim()) return null;

  const prompt = [
    'You are an academic peer-review assistant for a college research journal.',
    'Summarize the following document clearly for a peer reviewer.',
    'Do NOT mention any author names, personal emails, or roll numbers even if present in the text (keep it double-blind).',
    'Return ONLY valid JSON with this exact shape:',
    '{',
    '  "shortNote": "A clear, concise 2-3 sentence summary explaining what this document is about, its goal, and its main points.",',
    '  "highlights": ["4 to 5 concise bullet points covering key takeaways or findings"],',
    '  "keywords": ["5 to 8 short topic keywords"]',
    '}',
    '',
    `Document Title: ${String(title || 'Untitled').slice(0, 200)}`,
    `Subject Area: ${String(subjectArea || 'General').slice(0, 120)}`,
    abstract ? `Submitted Abstract: ${String(abstract).slice(0, 2500)}` : '',
    '',
    'Document Text:',
    excerpt || '(No extractable text inside PDF)',
  ].filter(Boolean).join('\n');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
          },
        }),
      }
    );

    if (!response.ok) {
      const errSnippet = (await response.text().catch(() => '')).slice(0, 200);
      console.warn(`Gemini summarize HTTP ${response.status}:`, errSnippet);
      return null;
    }

    const payload = await response.json();
    const parts =
      payload &&
      payload.candidates &&
      payload.candidates[0] &&
      payload.candidates[0].content &&
      Array.isArray(payload.candidates[0].content.parts)
        ? payload.candidates[0].content.parts
        : [];
    const textPart = parts.find((p) => p && typeof p.text === 'string');
    if (!textPart) return null;

    const cleanedJson = textPart.text
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleanedJson);

    const shortNote = String(parsed.shortNote || '').trim();
    const highlights = Array.isArray(parsed.highlights)
      ? parsed.highlights.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 6)
      : [];
    const keywords = Array.isArray(parsed.keywords)
      ? parsed.keywords.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8)
      : [];

    if (!shortNote) return null;
    return { shortNote, highlights, keywords, model };
  } catch (err) {
    console.warn('Gemini summarize failed, falling back to extractive:', err && err.message);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

app.get('/api/papers/:paperId/summarize', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }

  const role = req.session.user.role;
  if (!isEditorRole(role) && role !== 'reviewer') {
    return res.status(403).json({ error: 'Access denied.' });
  }

  try {
    let rows = [];
    if (isEditorRole(role)) {
      [rows] = await pool.execute(
        `SELECT paper_id, title, abstract, keywords, subject_area, current_version, file_path, original_filename
         FROM papers
         WHERE paper_id = ?
         LIMIT 1`,
        [paperId]
      );
    } else {
      [rows] = await pool.execute(
        `SELECT p.paper_id, p.title, p.abstract, p.keywords, p.subject_area, p.current_version, p.file_path, p.original_filename
         FROM papers p
         INNER JOIN reviewers r ON r.id = p.assigned_reviewer_id
         WHERE p.paper_id = ? AND p.review_assignment_status = 'accepted'
           AND (r.user_id = ? OR r.college_email = ?)
         LIMIT 1`,
        [paperId, req.session.user.user_id, req.session.user.email]
      );
    }

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Assigned paper not found.' });
    }

    const paper = rows[0];
    const safeStoredName = path.basename(String(paper.file_path || ''));
    const resolvedPath = path.resolve(UPLOADS_DIR, safeStoredName);
    if (!safeStoredName || !resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(403).json({ error: 'Access denied to this PDF file.' });
    }

    let buffer;
    try {
      buffer = await fsp.readFile(resolvedPath);
    } catch {
      return res.status(404).json({ error: 'PDF file is not available on the server.' });
    }

    if (!isPdfMagicBuffer(buffer)) {
      return res.status(400).json({ error: 'Stored file is not a valid PDF document.' });
    }

    const parser = new PDFParse({ data: buffer });
    let pages = 0;
    let rawText = '';
    try {
      const parsed = await parser.getText();
      pages = Number(parsed && parsed.total) || 0;
      rawText = String((parsed && parsed.text) || '');
    } finally {
      await parser.destroy().catch(() => {});
    }

    const summary = buildExtractiveSummary(rawText, paper.abstract, paper.keywords);
    const aiSummary = await summarizeWithGemini({
      title: paper.title,
      subjectArea: paper.subject_area,
      abstract: paper.abstract,
      rawText,
    });

    const useAi = Boolean(aiSummary);
    return res.json({
      paper_id: paper.paper_id,
      title: paper.title,
      subject_area: paper.subject_area,
      current_version: paper.current_version,
      filename: paper.original_filename || `paper-${paper.paper_id}.pdf`,
      pages,
      wordCount: summary.wordCount,
      readingMinutes: summary.readingMinutes,
      engine: useAi ? 'gemini' : 'extractive',
      shortNote: useAi ? aiSummary.shortNote : summary.shortNote,
      highlights: useAi && aiSummary.highlights.length > 0 ? aiSummary.highlights : summary.highlights,
      keywords: useAi && aiSummary.keywords.length > 0 ? aiSummary.keywords : summary.keywords,
      usedAbstractFallback: summary.usedAbstractFallback,
      note: summary.usedAbstractFallback
        ? 'No readable text was found inside the PDF (it may be scanned/image-only). Showing summary based on the submitted abstract.'
        : null,
    });
  } catch (err) {
    console.error('Summarize PDF error:', err);
    return res.status(500).json({
      error: 'Unable to summarize this PDF right now. Please ensure the file is not encrypted or corrupted.',
    });
  }
});

// ---------------------------------------------------------------------------
// GET /papers/:paperId/download — Protected PDF View / Download
// Authors: own papers only | Editors: all submitted | Reviewers: assigned only
// ---------------------------------------------------------------------------
app.get('/papers/:paperId/download', requireAuth, async (req, res) => {
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).send('Invalid paper ID.');
  }

  try {
    const role = req.session.user.role;
    let rows = [];
    if (isEditorRole(role)) {
      [rows] = await pool.execute(
        `SELECT paper_id, title, file_path, original_filename
         FROM papers WHERE paper_id = ? LIMIT 1`,
        [paperId]
      );
    } else if (role === 'reviewer') {
      [rows] = await pool.execute(
        `SELECT p.paper_id, p.title, p.file_path, p.original_filename
         FROM papers p
         INNER JOIN reviewers r ON r.id = p.assigned_reviewer_id
         WHERE p.paper_id = ? AND p.review_assignment_status = 'accepted'
           AND (r.user_id = ? OR r.college_email = ?)
         LIMIT 1`,
        [paperId, req.session.user.user_id, req.session.user.email]
      );
    } else {
      [rows] = await pool.execute(
        `SELECT paper_id, title, file_path, original_filename
         FROM papers WHERE paper_id = ? AND submitted_by = ? LIMIT 1`,
        [paperId, req.session.user.user_id]
      );
    }

    // Return 404 whether the paper doesn't exist or belongs to another user
    if (rows.length === 0) {
      return res.status(404).send('Paper not found.');
    }

    const paper = rows[0];
    let targetFilePath = paper.file_path;
    let targetOriginalName = paper.original_filename;
    const requestedVersion = req.query.version !== undefined ? Number(req.query.version) : null;
    if (Number.isInteger(requestedVersion) && requestedVersion > 0) {
      const [vRows] = await pool.execute(
        'SELECT file_path, original_filename FROM paper_versions WHERE paper_id = ? AND version_number = ? LIMIT 1',
        [paperId, requestedVersion]
      );
      if (vRows.length === 0) {
        return res.status(404).send('Requested paper version not found.');
      }
      targetFilePath = vRows[0].file_path;
      targetOriginalName = vRows[0].original_filename;
    }

    const safeStoredName = path.basename(String(targetFilePath || ''));
    const resolvedPath = path.resolve(UPLOADS_DIR, safeStoredName);

    // Strict path traversal guard
    if (
      !safeStoredName ||
      !resolvedPath.startsWith(UPLOADS_DIR + path.sep)
    ) {
      return res.status(403).send('Access denied.');
    }

    try {
      await fsp.access(resolvedPath, fs.constants.R_OK);
    } catch {
      return res.status(404).send('PDF file is not available on the server.');
    }

    const isInlineView = req.query.view === '1';
    const downloadName = sanitizeDownloadHeaderFilename(
      targetOriginalName || `paper-${paper.paper_id}.pdf`
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    if (isInlineView) {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    }
    res.setHeader(
      'Content-Disposition',
      `${isInlineView ? 'inline' : 'attachment'}; filename="${downloadName}"`
    );

    const stream = fs.createReadStream(resolvedPath);
    stream.on('error', (streamErr) => {
      console.error('File stream error:', streamErr);
      if (!res.headersSent) {
        res.status(500).send('Unable to read the PDF file.');
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  } catch (err) {
    console.error('Download route error:', err);
    return res.status(500).send('Unable to retrieve the requested file.');
  }
});

// ---------------------------------------------------------------------------
// Paper Review Comments (Auto-table + GET / POST / DELETE /api/papers/:paperId/comments)
// Double-blind: authors NEVER see reviewer name/email (shown as "Peer Reviewer")
// ---------------------------------------------------------------------------
const ALLOWED_COMMENT_CATEGORIES = new Set([
  'General',
  'Revision Required',
  'Strength',
  'Grammar / Formatting',
  'Methodology',
  'Citation',
]);

async function ensurePaperCommentsSchema() {
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS paper_comments (
      comment_id INT AUTO_INCREMENT PRIMARY KEY,
      paper_id INT NOT NULL,
      paper_version INT NOT NULL DEFAULT 1,
      user_id INT NOT NULL,
      author_role ENUM('reviewer','managing_editor','associate_editor','editor','admin') NOT NULL DEFAULT 'reviewer',
      page_number INT NULL,
      category VARCHAR(40) NOT NULL DEFAULT 'General',
      comment_text TEXT NOT NULL,
      highlight_rects JSON NULL,
      selected_text TEXT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_paper_comments_paper (paper_id),
      CONSTRAINT fk_paper_comments_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE,
      CONSTRAINT fk_paper_comments_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  async function addCommentColIfMissing(col, def) {
    const [rows] = await pool.execute(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'paper_comments' AND COLUMN_NAME = ?`,
      [col]
    );
    if (rows.length === 0) {
      await pool.execute(`ALTER TABLE paper_comments ADD COLUMN ${def}`);
    }
  }
  await addCommentColIfMissing('highlight_rects', 'highlight_rects JSON NULL AFTER comment_text');
  await addCommentColIfMissing('selected_text', 'selected_text TEXT NULL AFTER highlight_rects');
  await addCommentColIfMissing('paper_version', 'paper_version INT NOT NULL DEFAULT 1 AFTER paper_id');
  await addCommentColIfMissing('author_response', 'author_response TEXT NULL AFTER selected_text');
  await addCommentColIfMissing('status', "status ENUM('open','addressed','resolved') NOT NULL DEFAULT 'open' AFTER author_response");
  await addCommentColIfMissing('followup_note', 'followup_note TEXT NULL AFTER status');
  await addCommentColIfMissing('responded_at', 'responded_at DATETIME NULL AFTER followup_note');
  await addCommentColIfMissing('resolved_at', 'resolved_at DATETIME NULL AFTER responded_at');
  await addCommentColIfMissing('resolved_in_version', 'resolved_in_version INT NULL AFTER resolved_at');

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS paper_versions (
      version_id INT AUTO_INCREMENT PRIMARY KEY,
      paper_id INT NOT NULL,
      version_number INT NOT NULL,
      file_path VARCHAR(255) NOT NULL,
      original_filename VARCHAR(255) NULL,
      change_summary TEXT NULL,
      uploaded_by INT NOT NULL,
      uploaded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_paper_version (paper_id, version_number),
      CONSTRAINT fk_paper_versions_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE,
      CONSTRAINT fk_paper_versions_user FOREIGN KEY (uploaded_by) REFERENCES users(user_id) ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.execute(`
    INSERT IGNORE INTO paper_versions (paper_id, version_number, file_path, original_filename, change_summary, uploaded_by, uploaded_at)
    SELECT p.paper_id, COALESCE(p.current_version, 1), p.file_path, p.original_filename, 'Initial submission', p.submitted_by, COALESCE(p.submitted_at, NOW())
    FROM papers p
  `);

  // Persisted reviewer verification overrides for Version Merge
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS paper_comment_verifications (
      verification_id INT AUTO_INCREMENT PRIMARY KEY,
      paper_id INT NOT NULL,
      comment_id INT NOT NULL,
      from_version INT NOT NULL,
      to_version INT NOT NULL,
      override_status ENUM('changed','not_changed','needs_check','other_change') NOT NULL,
      updated_by INT NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_comment_ver_pair (comment_id, from_version, to_version),
      INDEX idx_pcv_paper (paper_id),
      CONSTRAINT fk_pcv_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE,
      CONSTRAINT fk_pcv_comment FOREIGN KEY (comment_id) REFERENCES paper_comments(comment_id) ON DELETE CASCADE,
      CONSTRAINT fk_pcv_user FOREIGN KEY (updated_by) REFERENCES users(user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Cached per-page Harper grammar & spelling results (paper_id, paper_version, page_number)
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS paper_language_cache (
      cache_id INT AUTO_INCREMENT PRIMARY KEY,
      paper_id INT NOT NULL,
      paper_version INT NOT NULL,
      page_number INT NOT NULL,
      issues_json LONGTEXT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_lang_cache (paper_id, paper_version, page_number),
      CONSTRAINT fk_plc_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Clear stale cached language results so current cleanup filters & dual engines apply cleanly
  await pool.execute(
    `DELETE FROM paper_language_cache WHERE issues_json NOT LIKE '%"cleanerVersion":2%'`
  );

  // Per-paper custom dictionary (technical terms, author names, acronyms)
  await pool.execute(`
    CREATE TABLE IF NOT EXISTS paper_dictionary_terms (
      term_id INT AUTO_INCREMENT PRIMARY KEY,
      paper_id INT NOT NULL,
      term VARCHAR(120) NOT NULL,
      term_lower VARCHAR(120) NOT NULL,
      added_by INT NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_paper_term (paper_id, term_lower),
      CONSTRAINT fk_pdt_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE,
      CONSTRAINT fk_pdt_user FOREIGN KEY (added_by) REFERENCES users(user_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

function sanitizeHighlightRects(raw) {
  if (raw === undefined || raw === null || raw === '') return { ok: true, value: null };
  let arr = raw;
  if (typeof arr === 'string') {
    try {
      arr = JSON.parse(arr);
    } catch {
      return { ok: false, error: 'Invalid highlight_rects JSON.' };
    }
  }
  if (!Array.isArray(arr)) {
    return { ok: false, error: 'highlight_rects must be an array of rectangles.' };
  }
  if (arr.length === 0) return { ok: true, value: null };
  if (arr.length > 200) {
    return { ok: false, error: 'Too many highlight rectangles (max 200).' };
  }
  const clean = [];
  for (const r of arr) {
    if (!r || typeof r !== 'object') {
      return { ok: false, error: 'Invalid highlight rectangle entry.' };
    }
    const x = Number(r.x);
    const y = Number(r.y);
    const w = Number(r.w);
    const h = Number(r.h);
    if (![x, y, w, h].every((v) => Number.isFinite(v))) {
      return { ok: false, error: 'Highlight rectangle coordinates must be numbers.' };
    }
    if (x < 0 || y < 0 || w <= 0 || h <= 0 || x > 1 || y > 1 || w > 1 || h > 1) {
      return { ok: false, error: 'Highlight rectangle coordinates must be normalized between 0 and 1.' };
    }
    const round5 = (n) => Math.round(n * 100000) / 100000;
    clean.push({
      x: round5(x),
      y: round5(y),
      w: round5(Math.min(w, 1 - x)),
      h: round5(Math.min(h, 1 - y)),
    });
  }
  return { ok: true, value: clean.length > 0 ? clean : null };
}

function parseHighlightRects(raw) {
  if (!raw) return null;
  const parsed = typeof raw === 'string'
    ? (() => { try { return JSON.parse(raw); } catch { return null; } })()
    : raw;
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  return parsed;
}

async function canAccessPaperForComments(user, paperId) {
  if (!user || !Number.isInteger(paperId) || paperId <= 0) return null;
  if (isEditorRole(user.role)) {
    const [rows] = await pool.execute(
      'SELECT paper_id, title, submitted_by, current_version FROM papers WHERE paper_id = ? LIMIT 1',
      [paperId]
    );
    return rows[0] ? { ...rows[0], access: 'editor' } : null;
  }
  if (user.role === 'reviewer') {
    const [rows] = await pool.execute(
      `SELECT p.paper_id, p.title, p.submitted_by, p.current_version
       FROM papers p
       INNER JOIN reviewers r ON r.id = p.assigned_reviewer_id
       WHERE p.paper_id = ? AND p.review_assignment_status = 'accepted'
         AND (r.user_id = ? OR r.college_email = ?)
       LIMIT 1`,
      [paperId, user.user_id, user.email]
    );
    return rows[0] ? { ...rows[0], access: 'reviewer' } : null;
  }
  // Author can only access their own paper
  const [rows] = await pool.execute(
    'SELECT paper_id, title, submitted_by, current_version FROM papers WHERE paper_id = ? AND submitted_by = ? LIMIT 1',
    [paperId, user.user_id]
  );
  return rows[0] ? { ...rows[0], access: 'author' } : null;
}

app.get('/api/papers/:paperId/comments', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }
  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access) {
      return res.status(404).json({ error: 'Paper not found.' });
    }

    const rawVersionParam = String(req.query.version || '').trim().toLowerCase();
    const wantAllVersions = rawVersionParam === 'all';
    const wantUnresolved = rawVersionParam === 'unresolved';
    const reqVersion = !wantAllVersions && !wantUnresolved && rawVersionParam ? Number(rawVersionParam) : null;
    const currentVersionNum = Number(access.current_version) || 1;
    const beforeVerParam = Number(req.query.before_version);
    const unresolvedBeforeVer =
      Number.isInteger(beforeVerParam) && beforeVerParam > 0
        ? beforeVerParam
        : currentVersionNum;
    const targetVersion =
      !wantAllVersions && !wantUnresolved && Number.isInteger(reqVersion) && reqVersion > 0
        ? reqVersion
        : currentVersionNum;

    let sql;
    let params;
    if (wantAllVersions) {
      sql = `SELECT c.comment_id, c.paper_id, c.paper_version, c.user_id, c.author_role,
                    c.page_number, c.category, c.comment_text, c.highlight_rects, c.selected_text,
                    c.author_response, c.status, c.followup_note, c.responded_at, c.resolved_at,
                    c.resolved_in_version, c.created_at, u.full_name
             FROM paper_comments c
             LEFT JOIN users u ON u.user_id = c.user_id
             WHERE c.paper_id = ?
             ORDER BY c.paper_version ASC, (c.page_number IS NULL), c.page_number ASC, c.created_at ASC, c.comment_id ASC`;
      params = [paperId];
    } else if (wantUnresolved) {
      sql = `SELECT c.comment_id, c.paper_id, c.paper_version, c.user_id, c.author_role,
                    c.page_number, c.category, c.comment_text, c.highlight_rects, c.selected_text,
                    c.author_response, c.status, c.followup_note, c.responded_at, c.resolved_at,
                    c.resolved_in_version, c.created_at, u.full_name
             FROM paper_comments c
             LEFT JOIN users u ON u.user_id = c.user_id
             WHERE c.paper_id = ? AND c.paper_version < ? AND c.status IN ('open', 'addressed')
             ORDER BY c.paper_version ASC, (c.page_number IS NULL), c.page_number ASC, c.created_at ASC, c.comment_id ASC`;
      params = [paperId, unresolvedBeforeVer];
    } else {
      sql = `SELECT c.comment_id, c.paper_id, c.paper_version, c.user_id, c.author_role,
                    c.page_number, c.category, c.comment_text, c.highlight_rects, c.selected_text,
                    c.author_response, c.status, c.followup_note, c.responded_at, c.resolved_at,
                    c.resolved_in_version, c.created_at, u.full_name
             FROM paper_comments c
             LEFT JOIN users u ON u.user_id = c.user_id
             WHERE c.paper_id = ? AND c.paper_version = ?
             ORDER BY (c.page_number IS NULL), c.page_number ASC, c.created_at ASC, c.comment_id ASC`;
      params = [paperId, targetVersion];
    }
    const [rows] = await pool.execute(sql, params);

    const comments = rows.map((row) => {
      const isOwn = Number(row.user_id) === Number(req.session.user.user_id);
      const isRev = row.author_role === 'reviewer';
      let authorLabel = isRev ? 'Peer Reviewer' : 'Editor';
      if (access.access === 'editor' && row.full_name) {
        authorLabel = `${row.full_name} (${isRev ? 'Reviewer' : 'Editor'})`;
      } else if (isOwn && access.access === 'reviewer') {
        authorLabel = 'You (Peer Reviewer)';
      }
      // Strictly never send reviewer's user_id, name, or email to the author
      return {
        comment_id: row.comment_id,
        paper_id: row.paper_id,
        paper_version: row.paper_version,
        author_role: row.author_role,
        author_label: authorLabel,
        page_number: row.page_number,
        category: row.category || 'General',
        comment_text: row.comment_text,
        selected_text: row.selected_text || null,
        highlight_rects: parseHighlightRects(row.highlight_rects),
        author_response: row.author_response || null,
        status: row.status || 'open',
        followup_note: row.followup_note || null,
        responded_at: row.responded_at || null,
        resolved_at: row.resolved_at || null,
        resolved_in_version: row.resolved_in_version || null,
        created_at: row.created_at,
        can_delete:
          access.access !== 'author' &&
          (isOwn ||
            req.session.user.role === 'managing_editor' ||
            req.session.user.role === 'admin'),
      };
    });

    return res.json({
      comments,
      paper_version: wantAllVersions ? 'all' : (wantUnresolved ? 'unresolved' : targetVersion),
      current_version: currentVersionNum,
      can_comment: access.access !== 'author',
    });
  } catch (err) {
    console.error('Load paper comments error:', err);
    return res.status(500).json({ error: 'Unable to load comments right now.' });
  }
});

app.post('/api/papers/:paperId/comments', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }

  const role = req.session.user.role;
  if (role !== 'reviewer' && !isEditorRole(role)) {
    return res.status(403).json({ error: 'Only assigned reviewers or editors can add review comments.' });
  }

  const body = req.body || {};
  const commentText = String(body.comment_text || '').trim();
  const category = ALLOWED_COMMENT_CATEGORIES.has(String(body.category || '').trim())
    ? String(body.category).trim()
    : 'General';
  const rawPage = body.page_number;
  let pageNumber = null;
  if (rawPage !== undefined && rawPage !== null && String(rawPage).trim() !== '') {
    const parsedPage = Number(rawPage);
    if (!Number.isInteger(parsedPage) || parsedPage < 1 || parsedPage > 999) {
      return res.status(400).json({ error: 'Page number must be a whole number between 1 and 999.' });
    }
    pageNumber = parsedPage;
  }

  if (commentText.length < 3 || commentText.length > 2000) {
    return res.status(400).json({ error: 'Comment must be between 3 and 2000 characters.' });
  }

  const rawSelectedText =
    typeof body.selected_text === 'string' ? body.selected_text.trim().slice(0, 2000) : '';
  const selectedText = rawSelectedText.length > 0 ? rawSelectedText : null;

  const rectsCheck = sanitizeHighlightRects(body.highlight_rects);
  if (!rectsCheck.ok) {
    return res.status(400).json({ error: rectsCheck.error });
  }
  const highlightRectsJson = rectsCheck.value ? JSON.stringify(rectsCheck.value) : null;

  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access || access.access === 'author') {
      return res.status(403).json({ error: 'You are not authorized to comment on this paper.' });
    }

    const storedRole = role === 'reviewer' ? 'reviewer' : role;
    const currentVersion = Number(access.current_version) || 1;
    if (body.paper_version !== undefined && body.paper_version !== null && String(body.paper_version).trim() !== '') {
      const requestedVer = Number(body.paper_version);
      if (!Number.isInteger(requestedVer) || requestedVer <= 0) {
        return res.status(400).json({ error: 'Invalid version number.' });
      }
      if (requestedVer !== currentVersion) {
        return res.status(403).json({
          error: `Older version v${requestedVer} is read-only. Switch back to latest (v${currentVersion}) to add new comments or highlights.`,
        });
      }
    }
    const paperVersion = currentVersion;
    const [result] = await pool.execute(
      `INSERT INTO paper_comments
         (paper_id, paper_version, user_id, author_role, page_number, category, comment_text, highlight_rects, selected_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        paperId,
        paperVersion,
        req.session.user.user_id,
        storedRole,
        pageNumber,
        category,
        commentText,
        highlightRectsJson,
        selectedText,
      ]
    );

    const [[created]] = await pool.execute(
      `SELECT comment_id, paper_id, paper_version, author_role, page_number, category,
              comment_text, highlight_rects, selected_text, author_response, status,
              followup_note, responded_at, resolved_at, resolved_in_version, created_at
       FROM paper_comments WHERE comment_id = ? LIMIT 1`,
      [result.insertId]
    );

    return res.status(201).json({
      ok: true,
      message: 'Comment added. It is now visible to the paper author.',
      comment: {
        ...created,
        highlight_rects: parseHighlightRects(created.highlight_rects),
        author_label: storedRole === 'reviewer' ? 'You (Peer Reviewer)' : 'You (Editor)',
        can_delete: true,
      },
    });
  } catch (err) {
    console.error('Add paper comment error:', err);
    return res.status(500).json({ error: 'Unable to save comment right now.' });
  }
});

app.delete('/api/papers/:paperId/comments/:commentId', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(paperId) || paperId <= 0 || !Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ error: 'Invalid comment request.' });
  }
  try {
    const [[row]] = await pool.execute(
      'SELECT comment_id, paper_id, user_id FROM paper_comments WHERE comment_id = ? AND paper_id = ? LIMIT 1',
      [commentId, paperId]
    );
    if (!row) {
      return res.status(404).json({ error: 'Comment not found.' });
    }
    const isOwner = Number(row.user_id) === Number(req.session.user.user_id);
    const isManager = req.session.user.role === 'managing_editor' || req.session.user.role === 'admin';
    if (!isOwner && !isManager) {
      return res.status(403).json({ error: 'You can only delete your own comments.' });
    }
    await pool.execute('DELETE FROM paper_comments WHERE comment_id = ?', [commentId]);
    return res.json({ ok: true, message: 'Comment deleted.' });
  } catch (err) {
    console.error('Delete paper comment error:', err);
    return res.status(500).json({ error: 'Unable to delete comment right now.' });
  }
});

// ---------------------------------------------------------------------------
// Revision Workflow APIs:
// - GET  /api/papers/:paperId/versions
// - POST /api/papers/:paperId/revise   (Author-only PDF upload, never overwrites)
// - PATCH /api/papers/:paperId/comments/:commentId/respond (Author-only)
// - PATCH /api/papers/:paperId/comments/:commentId/status  (Reviewer / Editor)
// - GET  /api/papers/:paperId/diff?from=1&to=2 (Whole-doc jsdiff, moved text ignored)
// ---------------------------------------------------------------------------
app.get('/api/papers/:paperId/versions', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }
  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access) return res.status(404).json({ error: 'Paper not found.' });
    if (req.session.user.role === 'reviewer' && access.access !== 'reviewer') {
      return res.status(403).json({ error: 'Only assigned reviewers can view versions of this paper.' });
    }

    const currentVer = Number(access.current_version) || 1;
    const [rows] = await pool.execute(
      `SELECT pv.version_number,
              pv.original_filename,
              pv.change_summary,
              pv.uploaded_at,
              (SELECT COUNT(*) FROM paper_comments pc WHERE pc.paper_id = pv.paper_id AND pc.paper_version = pv.version_number) AS comment_count
       FROM paper_versions pv
       WHERE pv.paper_id = ?
       ORDER BY pv.version_number DESC`,
      [paperId]
    );
    const versions = rows.map((r) => ({
      version_number: Number(r.version_number),
      original_filename: r.original_filename,
      change_summary: r.change_summary,
      uploaded_at: r.uploaded_at,
      comment_count: Number(r.comment_count) || 0,
      is_latest: Number(r.version_number) === currentVer,
    }));

    return res.json({
      paper_id: paperId,
      current_version: currentVer,
      versions,
    });
  } catch (err) {
    console.error('Load paper versions error:', err);
    return res.status(500).json({ error: 'Unable to load paper versions.' });
  }
});

app.post('/api/papers/:paperId/revise', requireAuth, handlePdfUpload, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const uploadedFile = req.file;
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    if (uploadedFile) await safeUnlink(uploadedFile.path);
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }

  const changeSummary = String((req.body && req.body.change_summary) || '').trim();
  if (!uploadedFile) {
    return res.status(400).json({ error: 'Please attach a revised PDF file.' });
  }
  if (changeSummary.length < 5 || changeSummary.length > 2000) {
    await safeUnlink(uploadedFile.path);
    return res.status(400).json({ error: 'Please provide a summary of changes (5 to 2000 characters).' });
  }

  const validPdf = await hasPdfMagicBytes(uploadedFile.path);
  if (!validPdf) {
    await safeUnlink(uploadedFile.path);
    return res.status(400).json({ error: 'Uploaded file is not a valid PDF document.' });
  }

  const storedFilename = path.basename(uploadedFile.filename);
  const originalFilename = String(uploadedFile.originalname || 'revised.pdf').slice(0, 255);

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [[paper]] = await conn.execute(
      'SELECT paper_id, submitted_by, file_path, original_filename, current_version, current_status, submitted_at FROM papers WHERE paper_id = ? LIMIT 1 FOR UPDATE',
      [paperId]
    );
    if (!paper) {
      await conn.rollback();
      await safeUnlink(uploadedFile.path);
      return res.status(404).json({ error: 'Paper not found.' });
    }
    // Strictly only the paper's author can upload revisions
    if (Number(paper.submitted_by) !== Number(req.session.user.user_id)) {
      await conn.rollback();
      await safeUnlink(uploadedFile.path);
      return res.status(403).json({ error: 'Only the paper author can upload a revised version.' });
    }
    if (paper.current_status === 'ready_to_publish' || paper.current_status === 'published') {
      await conn.rollback();
      await safeUnlink(uploadedFile.path);
      return res.status(400).json({
        error: 'This manuscript has already been approved for publication and cannot accept new revisions.',
      });
    }

    // Block revised upload while any review comment is still open (not marked addressed/resolved)
    const [[openRow]] = await conn.execute(
      "SELECT COUNT(*) AS cnt FROM paper_comments WHERE paper_id = ? AND status = 'open'",
      [paperId]
    );
    const openCommentsCount = Number(openRow && openRow.cnt) || 0;
    if (openCommentsCount > 0) {
      await conn.rollback();
      await safeUnlink(uploadedFile.path);
      return res.status(400).json({
        error: `Please mark all ${openCommentsCount} open review comment${openCommentsCount === 1 ? '' : 's'} as Addressed before uploading a revised version.`,
      });
    }

    const prevVersion = Number(paper.current_version) || 1;
    // Guarantee previous version record exists in paper_versions before advancing
    await conn.execute(
      `INSERT IGNORE INTO paper_versions
         (paper_id, version_number, file_path, original_filename, change_summary, uploaded_by, uploaded_at)
       VALUES (?, ?, ?, ?, 'Initial submission', ?, COALESCE(?, NOW()))`,
      [paperId, prevVersion, paper.file_path, paper.original_filename, paper.submitted_by, paper.submitted_at]
    );

    const nextVersion = prevVersion + 1;
    await conn.execute(
      `INSERT INTO paper_versions
         (paper_id, version_number, file_path, original_filename, change_summary, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [paperId, nextVersion, storedFilename, originalFilename, changeSummary, req.session.user.user_id]
    );

    await conn.execute(
      `UPDATE papers
       SET file_path = ?, original_filename = ?, current_version = ?, current_status = 'under_review'
       WHERE paper_id = ?`,
      [storedFilename, originalFilename, nextVersion, paperId]
    );

    await conn.commit();
    return res.status(201).json({
      ok: true,
      message: `Revised version v${nextVersion} uploaded successfully.`,
      version: {
        paper_id: paperId,
        version_number: nextVersion,
        original_filename: originalFilename,
        change_summary: changeSummary,
      },
    });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    await safeUnlink(uploadedFile.path);
    console.error('Upload revision error:', err);
    return res.status(500).json({ error: 'Unable to upload revised version right now.' });
  } finally {
    if (conn) conn.release();
  }
});

app.patch('/api/papers/:paperId/comments/:commentId/respond', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  const commentId = Number(req.params.commentId);
  const rawResp = req.body && req.body.author_response !== undefined && req.body.author_response !== null
    ? String(req.body.author_response).trim()
    : '';
  const authorResponse = rawResp.length > 0 ? rawResp : null;
  if (!Number.isInteger(paperId) || !Number.isInteger(commentId) || paperId <= 0 || commentId <= 0) {
    return res.status(400).json({ error: 'Invalid request.' });
  }
  if (authorResponse && authorResponse.length > 2000) {
    return res.status(400).json({ error: 'Response must be 2000 characters or fewer.' });
  }
  try {
    const [[paper]] = await pool.execute(
      'SELECT paper_id, submitted_by FROM papers WHERE paper_id = ? LIMIT 1',
      [paperId]
    );
    if (!paper) return res.status(404).json({ error: 'Paper not found.' });
    if (Number(paper.submitted_by) !== Number(req.session.user.user_id)) {
      return res.status(403).json({ error: 'Only the paper author can mark comments as addressed.' });
    }

    const [upd] = await pool.execute(
      `UPDATE paper_comments
       SET author_response = COALESCE(?, author_response), status = 'addressed', responded_at = NOW()
       WHERE comment_id = ? AND paper_id = ?`,
      [authorResponse, commentId, paperId]
    );
    if (upd.affectedRows === 0) {
      return res.status(404).json({ error: 'Comment not found.' });
    }
    return res.json({
      ok: true,
      message: 'Marked as addressed.',
      status: 'addressed',
      author_response: authorResponse,
    });
  } catch (err) {
    console.error('Author respond error:', err);
    return res.status(500).json({ error: 'Unable to save your response right now.' });
  }
});

app.patch('/api/papers/:paperId/comments/:commentId/status', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  const commentId = Number(req.params.commentId);
  const nextStatus = String((req.body && req.body.status) || '').trim().toLowerCase();
  const followupNote = String((req.body && req.body.followup_note) || '').trim().slice(0, 2000);

  if (!Number.isInteger(paperId) || !Number.isInteger(commentId) || paperId <= 0 || commentId <= 0) {
    return res.status(400).json({ error: 'Invalid request.' });
  }
  if (nextStatus !== 'open' && nextStatus !== 'resolved') {
    return res.status(400).json({ error: 'Status must be "resolved" or "open".' });
  }
  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access || access.access === 'author') {
      return res.status(403).json({ error: 'Only assigned reviewers or editors can update comment status.' });
    }
    const reqResolvedVer = req.body && req.body.resolved_in_version ? Number(req.body.resolved_in_version) : null;
    let resolvedInVersion = Number(access.current_version) || 1;
    if (nextStatus === 'resolved' && Number.isInteger(reqResolvedVer) && reqResolvedVer > 0) {
      const [vCheck] = await pool.execute(
        'SELECT version_number FROM paper_versions WHERE paper_id = ? AND version_number = ? LIMIT 1',
        [paperId, reqResolvedVer]
      );
      if (vCheck.length > 0) resolvedInVersion = reqResolvedVer;
    }

    const [upd] = await pool.execute(
      `UPDATE paper_comments
       SET status = ?,
           followup_note = CASE WHEN ? <> '' THEN ? ELSE followup_note END,
           resolved_at = CASE WHEN ? = 'resolved' THEN NOW() ELSE NULL END,
           resolved_in_version = CASE WHEN ? = 'resolved' THEN ? ELSE NULL END
       WHERE comment_id = ? AND paper_id = ?`,
      [nextStatus, followupNote, followupNote, nextStatus, nextStatus, resolvedInVersion, commentId, paperId]
    );
    if (upd.affectedRows === 0) {
      return res.status(404).json({ error: 'Comment not found.' });
    }
    return res.json({
      ok: true,
      message: nextStatus === 'resolved' ? `Comment marked as resolved in v${resolvedInVersion}.` : 'Comment marked as still open.',
      status: nextStatus,
      resolved_in_version: nextStatus === 'resolved' ? resolvedInVersion : null,
      followup_note: followupNote || null,
    });
  } catch (err) {
    console.error('Update comment status error:', err);
    return res.status(500).json({ error: 'Unable to update comment status.' });
  }
});

// Whole-document segment extractor for page-aware jsdiff comparison
function extractSegmentsByPage(pages) {
  const segments = [];
  for (const pg of pages || []) {
    const pageNum = Number(pg.num) || 1;
    const cleaned = String(pg.text || '')
      // Strip common multi-line PDF footer boilerplate & standalone DOIs before line splitting
      .replace(/this\s+publication\s+is\s+available[\s\S]{0,90}?from:\s*https?:\/\/\S+/gi, '\n')
      .replace(/this\s+publication\s+is\s+available\s+free\s+of\s+charge(?:\s+from:)?/gi, '\n')
      .replace(/https?:\/\/doi\.org\/\S+/gi, '\n')
      .replace(/^[_\-–—=]{6,}$/gm, '\n')
      .replace(/\r/g, '\n')
      .replace(/(\w)-\n(\w)/g, '$1$2')
      .replace(/^\s*\d+\s*\/\s*\d+\s*$/gm, ' ')
      .replace(/^\s*page\s+\d+(?:\s+of\s+\d+)?\s*$/gim, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{2,}/g, '\n');

    const lines = cleaned.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    for (const line of lines) {
      if (/^(this$|publication$|is available|free$|of charge|from:?$|\d{1,3}$)/i.test(line)) {
        continue;
      }
      // Split long lines cleanly on sentence boundaries
      const parts = line.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length >= 6);
      for (const p of parts) {
        const norm = p
          .replace(/[\u00a8\u00b4\u02c7\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (norm.length >= 4) {
          segments.push({ text: p, norm, page: pageNum });
        }
      }
    }
  }
  return segments;
}

function segmentWordSimilarity(normA, normB) {
  const a = new Set(normA.split(' ').filter(Boolean));
  const b = new Set(normB.split(' ').filter(Boolean));
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared += 1;
  return shared / (a.size + b.size - shared);
}

app.get('/api/papers/:paperId/diff', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  const fromVer = Number(req.query.from);
  const toVer = Number(req.query.to);

  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }
  if (!Number.isInteger(fromVer) || !Number.isInteger(toVer) || fromVer <= 0 || toVer <= 0) {
    return res.status(400).json({ error: 'Please specify valid "from" and "to" version numbers.' });
  }

  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access) return res.status(404).json({ error: 'Paper not found.' });

    const [vRows] = await pool.execute(
      'SELECT version_number, file_path, original_filename, change_summary, uploaded_at FROM paper_versions WHERE paper_id = ? AND version_number IN (?, ?)',
      [paperId, fromVer, toVer]
    );
    const oldRow = vRows.find((r) => Number(r.version_number) === fromVer);
    const newRow = vRows.find((r) => Number(r.version_number) === toVer);
    if (!oldRow || !newRow) {
      return res.status(404).json({ error: 'One or both requested PDF versions were not found.' });
    }

    async function readVersionPages(filePath) {
      const safeName = path.basename(String(filePath || ''));
      const fullPath = path.resolve(UPLOADS_DIR, safeName);
      if (!safeName || !fullPath.startsWith(UPLOADS_DIR + path.sep)) {
        throw new Error('Access denied');
      }
      const buf = await fsp.readFile(fullPath);
      const parser = new PDFParse({ data: buf });
      try {
        const parsed = await parser.getText();
        return { pages: parsed.pages || [], totalPages: parsed.total || 0 };
      } finally {
        await parser.destroy().catch(() => {});
      }
    }

    const [oldDoc, newDoc] = await Promise.all([
      readVersionPages(oldRow.file_path),
      readVersionPages(newRow.file_path),
    ]);

    const oldSegs = extractSegmentsByPage(oldDoc.pages);
    const newSegs = extractSegmentsByPage(newDoc.pages);

    // Whole-document exact match multiset so text that only MOVED pages is NOT flagged as changed
    const newPool = new Map();
    newSegs.forEach((s, idx) => {
      if (!newPool.has(s.norm)) newPool.set(s.norm, []);
      newPool.get(s.norm).push(idx);
    });

    const matchedNewIdx = new Set();
    const unmatchedOld = [];
    let movedUnchanged = 0;

    for (const oSeg of oldSegs) {
      const list = newPool.get(oSeg.norm);
      if (list && list.length > 0) {
        const nIdx = list.shift();
        matchedNewIdx.add(nIdx);
        if (newSegs[nIdx].page !== oSeg.page) movedUnchanged += 1;
      } else {
        unmatchedOld.push(oSeg);
      }
    }

    const unmatchedNew = newSegs.filter((_, idx) => !matchedNewIdx.has(idx));

    // Pair high-overlap unmatched old/new segments as "edited" using jsdiff word diff
    const usedNew = new Set();
    const changes = [];

    for (const oSeg of unmatchedOld) {
      let bestIdx = -1;
      let bestSim = 0;
      for (let j = 0; j < unmatchedNew.length; j += 1) {
        if (usedNew.has(j)) continue;
        const sim = segmentWordSimilarity(oSeg.norm, unmatchedNew[j].norm);
        if (sim > bestSim) {
          bestSim = sim;
          bestIdx = j;
        }
      }
      if (bestIdx !== -1 && bestSim >= 0.28) {
        usedNew.add(bestIdx);
        const nSeg = unmatchedNew[bestIdx];
        const wordDiff = jsDiff.diffWords(oSeg.text, nSeg.text).map((part) => ({
          value: part.value,
          added: Boolean(part.added),
          removed: Boolean(part.removed),
        }));
        changes.push({
          type: 'edited',
          oldPage: oSeg.page,
          newPage: nSeg.page,
          oldText: oSeg.text,
          newText: nSeg.text,
          diffParts: wordDiff,
        });
      } else {
        changes.push({
          type: 'removed',
          oldPage: oSeg.page,
          newPage: null,
          oldText: oSeg.text,
          newText: null,
        });
      }
    }

    unmatchedNew.forEach((nSeg, idx) => {
      if (!usedNew.has(idx)) {
        changes.push({
          type: 'added',
          oldPage: null,
          newPage: nSeg.page,
          oldText: null,
          newText: nSeg.text,
        });
      }
    });

    // Sort cleanly by primary page number
    changes.sort((a, b) => {
      const pa = a.newPage || a.oldPage || 0;
      const pb = b.newPage || b.oldPage || 0;
      return pa - pb;
    });

    const summary = {
      added: changes.filter((c) => c.type === 'added').length,
      removed: changes.filter((c) => c.type === 'removed').length,
      edited: changes.filter((c) => c.type === 'edited').length,
      movedUnchanged,
    };

    // Build flat page-scoped highlight lists for red (v1 removed/old) & green (v2 added/new) PDF overlays
    const removedHighlights = [];
    const addedHighlights = [];
    for (const ch of changes) {
      if (ch.type === 'removed' && ch.oldText) {
        removedHighlights.push({ page: Number(ch.oldPage) || 1, text: ch.oldText, kind: 'removed' });
      } else if (ch.type === 'added' && ch.newText) {
        addedHighlights.push({ page: Number(ch.newPage) || 1, text: ch.newText, kind: 'added' });
      } else if (ch.type === 'edited' && Array.isArray(ch.diffParts)) {
        for (const part of ch.diffParts) {
          const clean = String(part.value || '').trim();
          if (clean.length < 2) continue;
          if (part.removed) {
            removedHighlights.push({ page: Number(ch.oldPage) || 1, text: clean, kind: 'edited' });
          } else if (part.added) {
            addedHighlights.push({ page: Number(ch.newPage) || 1, text: clean, kind: 'edited' });
          }
        }
      }
    }

    return res.json({
      paper_id: paperId,
      from_version: fromVer,
      to_version: toVer,
      from_pages: oldDoc.totalPages,
      to_pages: newDoc.totalPages,
      change_summary: newRow.change_summary || null,
      summary,
      changes: changes.slice(0, 250),
      removedHighlights: removedHighlights.slice(0, 400),
      addedHighlights: addedHighlights.slice(0, 400),
      truncated: changes.length > 250,
    });
  } catch (err) {
    console.error('Paper diff error:', err);
    return res.status(500).json({ error: 'Unable to compare these PDF versions right now.' });
  }
});

// ---------------------------------------------------------------------------
// Version Merge Comparison & Persisted Reviewer Verification Overrides
// ---------------------------------------------------------------------------
const ALLOWED_MERGE_STATUSES = new Set(['changed', 'not_changed', 'needs_check', 'other_change']);

function normalizeExactText(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeMergeText(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenOverlapRatio(normNeedle, normHaystack) {
  const nTokens = normNeedle.split(' ').filter((w) => w.length >= 2);
  if (nTokens.length === 0) return 0;
  const hSet = new Set(normHaystack.split(' ').filter((w) => w.length >= 2));
  let hits = 0;
  for (const w of nTokens) if (hSet.has(w)) hits += 1;
  return hits / nTokens.length;
}

function countNormOccurrences(haystack, needle) {
  if (!haystack || !needle) return 0;
  let count = 0;
  let pos = 0;
  while ((pos = haystack.indexOf(needle, pos)) !== -1) {
    count += 1;
    pos += needle.length;
  }
  return count;
}

function getCleanPageLines(rawText) {
  // Strip common multi-line PDF footer boilerplate (e.g. NIST DOI footer split across lines)
  const cleanedRaw = String(rawText || '')
    .replace(/this\s+publication\s+is\s+available[\s\S]{0,90}?from:\s*https?:\/\/\S+/gi, '\n')
    .replace(/this\s+publication\s+is\s+available\s+free\s+of\s+charge(?:\s+from:)?/gi, '\n')
    .replace(/https?:\/\/doi\.org\/\S+/gi, '\n')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ');
  return cleanedRaw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 2 && !/^[_\-–—=]{6,}$/.test(l));
}

function findSamePageLineDelta(oldRawPageText, newRawPageText, selRaw) {
  const oldLines = getCleanPageLines(oldRawPageText);
  const newLines = getCleanPageLines(newRawPageText);

  // Multiset subtraction of exact lines so unchanged lines on the page are ignored
  const newExactPool = new Map();
  newLines.forEach((l) => newExactPool.set(l, (newExactPool.get(l) || 0) + 1));
  const onlyOldLines = [];
  for (const l of oldLines) {
    const cnt = newExactPool.get(l) || 0;
    if (cnt > 0) newExactPool.set(l, cnt - 1);
    else onlyOldLines.push(l);
  }

  const oldExactPool = new Map();
  oldLines.forEach((l) => oldExactPool.set(l, (oldExactPool.get(l) || 0) + 1));
  const onlyNewLines = [];
  for (const l of newLines) {
    const cnt = oldExactPool.get(l) || 0;
    if (cnt > 0) oldExactPool.set(l, cnt - 1);
    else onlyNewLines.push(l);
  }

  // Filter out residual standalone footer / header / page-number fragments
  const isFooterNoise = (line) =>
    /^(this publication is available|this$|publication$|is available|free$|of charge|from:?$|https?:\/\/doi\.org|\d{1,3}$)/i.test(line);
  const cleanOldOnly = onlyOldLines.filter((l) => !isFooterNoise(l));
  const cleanNewOnly = onlyNewLines.filter((l) => !isFooterNoise(l));

  const exactSel = normalizeExactText(selRaw);
  const normSel = normalizeMergeText(selRaw);
  if (!normSel) return null;

  // Find lines in cleanOldOnly that contain or overlap with the reviewer's selection
  const matchedOldLines = [];
  for (let i = 0; i < cleanOldOnly.length; i += 1) {
    const lExact = normalizeExactText(cleanOldOnly[i]);
    const lNorm = normalizeMergeText(cleanOldOnly[i]);
    const firstPart = exactSel.slice(0, 48);
    if (
      lExact.includes(exactSel) ||
      exactSel.includes(lExact) ||
      (firstPart.length >= 6 && lExact.includes(firstPart)) ||
      lNorm.includes(normSel) ||
      (lNorm.length >= 8 && normSel.includes(lNorm)) ||
      tokenOverlapRatio(normSel, lNorm) >= 0.45
    ) {
      matchedOldLines.push(cleanOldOnly[i]);
    }
  }

  if (matchedOldLines.length === 0) return null;

  const oldCombined = matchedOldLines.join(' ').trim();
  const oldCombinedNorm = normalizeMergeText(oldCombined);

  // Exclude v2 lines that are only re-numbered citations/items or spacing/accent re-wraps already present on v1 page
  const oldNormalizedFlat = normalizeMergeText(oldRawPageText);
  const oldExactAccentFreeFlat = normalizeExactText(String(oldRawPageText || '').replace(/[\u00b4\u0300-\u036f]/g, '')).replace(/\s+/g, '');
  const genuineNewLines = cleanNewOnly.filter((line) => {
    const isNumberedRef = /^\[\d+\]\s*/.test(line);
    if (isNumberedRef) {
      const withoutIndex = normalizeMergeText(line.replace(/^\[\d+\]\s*/, ''));
      if (withoutIndex.length >= 16 && oldNormalizedFlat.includes(withoutIndex)) {
        return false;
      }
    }
    // Check if an OCR/accent-split line (e.g. "Vi´egas" vs "Vie´ gas") is identical on v1 page ignoring acute spacing (preserve punctuation!)
    if (/[\u00b4\u0300-\u036f]/.test(line)) {
      const lineAccentFree = normalizeExactText(line.replace(/[\u00b4\u0300-\u036f]/g, '')).replace(/\s+/g, '');
      if (lineAccentFree.length >= 18 && oldExactAccentFreeFlat.includes(lineAccentFree)) {
        return false;
      }
    }
    return true;
  });

  // Pair best matching changed line(s) on the same v2 page (skip reverse subset overlap so 1-2 word lines don't win)
  let bestNewIdx = -1;
  let bestScore = 0;
  for (let j = 0; j < genuineNewLines.length; j += 1) {
    const nNorm = normalizeMergeText(genuineNewLines[j]);
    if (!nNorm) continue;
    const nTokCount = nNorm.split(' ').filter(Boolean).length;
    const directSim = segmentWordSimilarity(oldCombinedNorm, nNorm);
    const selOverlap = nTokCount >= 2 ? tokenOverlapRatio(normSel, nNorm) : 0;
    const sim = Math.max(directSim, selOverlap);
    if (sim > bestScore) {
      bestScore = sim;
      bestNewIdx = j;
    }
  }

  // If multiple lines of a paragraph were rewritten completely into a different multi-line paragraph, report 'rewritten' instead of a 1-line edit
  const isLongRewrite = matchedOldLines.length >= 2 && genuineNewLines.length >= 2 && bestScore < 0.45;

  if (!isLongRewrite && bestNewIdx !== -1 && bestScore >= 0.25) {
    const newLine = genuineNewLines[bestNewIdx];
    const wordDiff = jsDiff.diffWordsWithSpace(oldCombined, newLine).map((p) => ({
      value: p.value,
      added: Boolean(p.added),
      removed: Boolean(p.removed),
    }));
    return {
      kind: 'edited',
      oldLine: oldCombined,
      newLine,
      diffParts: wordDiff,
    };
  }

    // Long paragraph rewritten cleanly on same page (e.g., "Make It short" -> completely different wording on same page)
  if (genuineNewLines.length > 0 && cleanOldOnly.length >= 2 && matchedOldLines.length >= 1 && !/^\[\d+\]/.test(oldCombined)) {
    const newBlock = genuineNewLines.slice(0, 6).join(' ').trim();
    if (newBlock.length >= 12) {
      return {
        kind: 'rewritten',
        oldLine: oldCombined.slice(0, 320),
        newLine: newBlock.slice(0, 320),
        oldScopeLines: cleanOldOnly,
        newScopeLines: genuineNewLines,
        diffParts: null,
      };
    }
  }

  // Removed cleanly from this page with no replacement line
  return {
    kind: 'removed',
    oldLine: oldCombined.slice(0, 320),
    newLine: null,
    oldScopeLines: matchedOldLines,
    newScopeLines: [],
    diffParts: null,
  };
}

app.get('/api/papers/:paperId/merge-compare', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  const fromVer = Number(req.query.from);
  const toVer = Number(req.query.to);

  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }
  if (!Number.isInteger(fromVer) || !Number.isInteger(toVer) || fromVer <= 0 || toVer <= 0 || fromVer === toVer) {
    return res.status(400).json({ error: 'Choose two different version numbers to compare.' });
  }

  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access || access.access === 'author') {
      return res.status(403).json({ error: 'Only assigned reviewers or editors can run Version Merge.' });
    }

    const [vRows] = await pool.execute(
      'SELECT version_number, file_path, original_filename, change_summary, uploaded_at FROM paper_versions WHERE paper_id = ? AND version_number IN (?, ?)',
      [paperId, fromVer, toVer]
    );
    const oldRow = vRows.find((r) => Number(r.version_number) === fromVer);
    const newRow = vRows.find((r) => Number(r.version_number) === toVer);
    if (!oldRow || !newRow) {
      return res.status(404).json({ error: 'One or both requested PDF versions were not found.' });
    }

    async function readVersionPages(filePath) {
      const safeName = path.basename(String(filePath || ''));
      const fullPath = path.resolve(UPLOADS_DIR, safeName);
      if (!safeName || !fullPath.startsWith(UPLOADS_DIR + path.sep)) {
        throw new Error('Access denied');
      }
      const buf = await fsp.readFile(fullPath);
      const parser = new PDFParse({ data: buf });
      try {
        const parsed = await parser.getText();
        return { pages: parsed.pages || [], totalPages: parsed.total || 0 };
      } finally {
        await parser.destroy().catch(() => {});
      }
    }

    const [oldDoc, newDoc, commentRowsResult, overrideRowsResult] = await Promise.all([
      readVersionPages(oldRow.file_path),
      readVersionPages(newRow.file_path),
      pool.execute(
        `SELECT comment_id, paper_version, page_number, category, comment_text,
                selected_text, highlight_rects, author_response, status, created_at
         FROM paper_comments
         WHERE paper_id = ? AND paper_version = ?
         ORDER BY COALESCE(page_number, 999999) ASC, created_at ASC`,
        [paperId, fromVer]
      ),
      pool.execute(
        `SELECT comment_id, override_status, updated_at
         FROM paper_comment_verifications
         WHERE paper_id = ? AND from_version = ? AND to_version = ?`,
        [paperId, fromVer, toVer]
      ),
    ]);

    const comments = commentRowsResult[0] || [];
    const overrideMap = new Map();
    for (const ov of overrideRowsResult[0] || []) {
      overrideMap.set(Number(ov.comment_id), ov.override_status);
    }

    const oldSegs = extractSegmentsByPage(oldDoc.pages);
    const newSegs = extractSegmentsByPage(newDoc.pages);

    const oldHasText = oldSegs.length > 0;
    const newHasText = newSegs.length > 0;

    if (!oldHasText || !newHasText) {
      return res.json({
        paper_id: paperId,
        from_version: fromVer,
        to_version: toVer,
        from_pages: oldDoc.totalPages,
        to_pages: newDoc.totalPages,
        change_summary: newRow.change_summary || null,
        no_text: true,
        no_text_message: !oldHasText && !newHasText
          ? 'Neither PDF contains readable text (they may be scanned images). Text merge comparison requires selectable text.'
          : !oldHasText
            ? `Version v${fromVer} contains no readable text.`
            : `Version v${toVer} contains no readable text.`,
        no_comments: comments.length === 0,
        no_changes: false,
        counts: { changed: 0, not_changed: 0, needs_check: 0, other_change: 0 },
        items: [],
        removedGhosts: [],
      });
    }

    // Build normalized page maps (both exact punctuation-preserving & word-only, plus raw text)
    const oldNormPages = (oldDoc.pages || []).map((pg) => ({
      page: Number(pg.num) || 1,
      exact: normalizeExactText(pg.text),
      norm: normalizeMergeText(pg.text),
      raw: String(pg.text || ''),
    }));
    const newNormPages = (newDoc.pages || []).map((pg) => ({
      page: Number(pg.num) || 1,
      exact: normalizeExactText(pg.text),
      norm: normalizeMergeText(pg.text),
      raw: String(pg.text || ''),
    }));

    // 1. Whole-document exact segment match pool (including renumbered citations [N] -> [N-1])
    const newPool = new Map();
    const newBodyPool = new Map();
    newSegs.forEach((s, idx) => {
      if (!newPool.has(s.norm)) newPool.set(s.norm, []);
      newPool.get(s.norm).push(idx);
      if (/^\[\d+\]\s*/.test(s.text)) {
        const bodyNorm = normalizeMergeText(s.text.replace(/^\[\d+\]\s*/, ''));
        if (bodyNorm.length >= 4) {
          if (!newBodyPool.has(bodyNorm)) newBodyPool.set(bodyNorm, []);
          newBodyPool.get(bodyNorm).push(idx);
        }
      }
    });

    const matchedNewSegIdx = new Set();
    const matchedOldToNew = new Map(); // oldIdx -> newIdx
    const unmatchedOldIdx = [];

    oldSegs.forEach((oSeg, oIdx) => {
      const list = newPool.get(oSeg.norm);
      while (list && list.length > 0 && matchedNewSegIdx.has(list[0])) list.shift();
      if (list && list.length > 0) {
        const nIdx = list.shift();
        matchedNewSegIdx.add(nIdx);
        matchedOldToNew.set(oIdx, nIdx);
        return;
      }
      if (/^\[\d+\]\s*/.test(oSeg.text)) {
        const bodyNorm = normalizeMergeText(oSeg.text.replace(/^\[\d+\]\s*/, ''));
        const bList = newBodyPool.get(bodyNorm);
        while (bList && bList.length > 0 && matchedNewSegIdx.has(bList[0])) bList.shift();
        if (bList && bList.length > 0) {
          const nIdx = bList.shift();
          matchedNewSegIdx.add(nIdx);
          matchedOldToNew.set(oIdx, nIdx);
          return;
        }
      }
      unmatchedOldIdx.push(oSeg ? oIdx : -1);
    });

    const unmatchedNewIndices = [];
    newSegs.forEach((_, nIdx) => {
      if (!matchedNewSegIdx.has(nIdx)) unmatchedNewIndices.push(nIdx);
    });

    // 2. Pair unmatched old segments to closest unmatched new segments (edited vs removed vs added)
    const pairedNewIndices = new Set();
    const editedPairs = []; // { oldIdx, newIdx, sim, diffParts }
    const removedOldIndices = [];

    for (const oIdx of unmatchedOldIdx) {
      const oSeg = oldSegs[oIdx];
      let bestN = -1;
      let bestSim = 0;
      for (const nIdx of unmatchedNewIndices) {
        if (pairedNewIndices.has(nIdx)) continue;
        const sim = segmentWordSimilarity(oSeg.norm, newSegs[nIdx].norm);
        if (sim > bestSim) {
          bestSim = sim;
          bestN = nIdx;
        }
      }
      if (bestN !== -1 && bestSim >= 0.25) {
        pairedNewIndices.add(bestN);
        const diffParts = jsDiff.diffWords(oSeg.text, newSegs[bestN].text).map((part) => ({
          value: part.value,
          added: Boolean(part.added),
          removed: Boolean(part.removed),
        }));
        editedPairs.push({ oldIdx: oIdx, newIdx: bestN, sim: bestSim, diffParts });
      } else {
        removedOldIndices.push(oIdx);
      }
    }

    const pureAddedNewIndices = unmatchedNewIndices.filter((nIdx) => !pairedNewIndices.has(nIdx));

    // 3. Classify each v1 reviewer comment conservatively (NEVER using author "addressed" status as proof!)
    const claimedOldSegIndices = new Set();
    const claimedNewSegIndices = new Set();
    const claimedEditPairIndices = new Set();
    const items = [];

    function claimMatchingSegmentsOnPage(pageNum, textList, isOldSide) {
      const cleanNeedles = (textList || [])
        .map((t) => normalizeMergeText(t))
        .filter((n) => n.length >= 4);
      if (cleanNeedles.length === 0) return;

      if (isOldSide) {
        oldSegs.forEach((seg, idx) => {
          if (pageNum && seg.page !== pageNum) return;
          if (cleanNeedles.some((n) => seg.norm.includes(n) || n.includes(seg.norm) || tokenOverlapRatio(n, seg.norm) >= 0.5)) {
            claimedOldSegIndices.add(idx);
          }
        });
        editedPairs.forEach((pair, pIdx) => {
          const oSeg = oldSegs[pair.oldIdx];
          if (pageNum && oSeg.page !== pageNum) return;
          if (cleanNeedles.some((n) => oSeg.norm.includes(n) || n.includes(oSeg.norm) || tokenOverlapRatio(n, oSeg.norm) >= 0.5)) {
            claimedEditPairIndices.add(pIdx);
            claimedOldSegIndices.add(pair.oldIdx);
            claimedNewSegIndices.add(pair.newIdx);
          }
        });
      } else {
        newSegs.forEach((seg, idx) => {
          if (pageNum && seg.page !== pageNum) return;
          if (cleanNeedles.some((n) => seg.norm.includes(n) || n.includes(seg.norm) || tokenOverlapRatio(n, seg.norm) >= 0.5)) {
            claimedNewSegIndices.add(idx);
          }
        });
        editedPairs.forEach((pair, pIdx) => {
          const nSeg = newSegs[pair.newIdx];
          if (pageNum && nSeg.page !== pageNum) return;
          if (cleanNeedles.some((n) => nSeg.norm.includes(n) || n.includes(nSeg.norm) || tokenOverlapRatio(n, nSeg.norm) >= 0.5)) {
            claimedEditPairIndices.add(pIdx);
            claimedOldSegIndices.add(pair.oldIdx);
            claimedNewSegIndices.add(pair.newIdx);
          }
        });
      }
    }

    for (const c of comments) {
      const selRaw = typeof c.selected_text === 'string' ? c.selected_text.trim() : '';
      const normSel = normalizeMergeText(selRaw);
      const savedOverride = overrideMap.get(Number(c.comment_id)) || null;
      const baseItem = {
        id: 'comment-' + String(c.comment_id),
        kind: 'comment',
        comment_id: Number(c.comment_id),
        category: c.category || 'General',
        comment_text: c.comment_text || '',
        author_response: c.author_response || null,
        author_status: c.status || 'open',
        old_page: c.page_number ? Number(c.page_number) : null,
        new_page: c.page_number ? Number(c.page_number) : null,
        moved: false,
        v1_text: selRaw || null,
        v2_text: null,
        highlight_text: null, // text to locate & highlight on merged v2 page
        removed_snippet: null,
        reason: '',
        auto_status: 'needs_check',
        override_status: savedOverride,
        effective_status: savedOverride || 'needs_check',
      };

      // Rule: comments without highlighted text go under "Needs check"
      if (normSel.length < 3) {
        baseItem.reason = `v${fromVer} Page ${baseItem.old_page || '?'} has no highlighted text — check manually in v${toVer}.`;
        items.push(baseItem);
        continue;
      }

      // 0. Check same-page line-level diff FIRST so specific page edits (single words, punctuation,
      //    headings, shortened paragraphs, or removed entries) show the EXACT changed v1 -> v2 words!
      const oldSamePageObj = baseItem.old_page
        ? oldNormPages.find((pg) => pg.page === baseItem.old_page)
        : null;
      const newSamePageObj = baseItem.old_page
        ? newNormPages.find((pg) => pg.page === baseItem.old_page)
        : null;

      const samePageDelta =
        oldSamePageObj && newSamePageObj
          ? findSamePageLineDelta(oldSamePageObj.raw, newSamePageObj.raw, selRaw)
          : null;

      if (samePageDelta) {
        if (samePageDelta.kind === 'edited') {
          const addedWords = (samePageDelta.diffParts || []).filter((p) => p.added).map((p) => p.value.trim()).filter(Boolean);
          const removedWords = (samePageDelta.diffParts || []).filter((p) => p.removed).map((p) => p.value.trim()).filter(Boolean);
          baseItem.old_page = baseItem.old_page;
          baseItem.new_page = baseItem.old_page;
          baseItem.moved = false;
          baseItem.v1_text = samePageDelta.oldLine;
          baseItem.v2_text = samePageDelta.newLine;
          baseItem.diff_parts = samePageDelta.diffParts;
          baseItem.highlight_text = samePageDelta.newLine.slice(0, 120);
          baseItem.removed_snippet = removedWords.join(' ').slice(0, 140) || selRaw;
          claimMatchingSegmentsOnPage(baseItem.old_page, [samePageDelta.oldLine, selRaw], true);
          claimMatchingSegmentsOnPage(baseItem.new_page, [samePageDelta.newLine], false);
          const wordsAllSamePunctOnly = normalizeMergeText(samePageDelta.oldLine) === normalizeMergeText(samePageDelta.newLine);
          if (wordsAllSamePunctOnly) {
            baseItem.auto_status = 'changed';
            baseItem.reason = `In v${toVer} (Page ${baseItem.new_page}), punctuation changed from "${removedWords.join(' ')}" in v${fromVer} (Page ${baseItem.old_page}) to "${addedWords.join(' ')}".`;
          } else if (removedWords.length > 0 && addedWords.length === 0) {
            baseItem.auto_status = 'changed';
            baseItem.reason = `In v${toVer} (Page ${baseItem.new_page}), "${removedWords.join(' ')}" from v${fromVer} (Page ${baseItem.old_page}) was removed.`;
          } else {
            baseItem.auto_status = 'needs_check';
            baseItem.reason = `In v${toVer} (Page ${baseItem.new_page}), "${removedWords.join(' ') || selRaw.slice(0, 40)}" from v${fromVer} (Page ${baseItem.old_page}) changed to "${addedWords.join(' ')}". Verify accuracy.`;
          }
          baseItem.effective_status = savedOverride || baseItem.auto_status;
          items.push(baseItem);
          continue;
        }
        if (samePageDelta.kind === 'rewritten') {
          baseItem.new_page = baseItem.old_page;
          baseItem.moved = false;
          baseItem.v1_text = samePageDelta.oldLine;
          baseItem.v2_text = samePageDelta.newLine;
          baseItem.highlight_text = samePageDelta.newLine.slice(0, 120);
          baseItem.removed_snippet = samePageDelta.oldLine.slice(0, 140);
          claimMatchingSegmentsOnPage(baseItem.old_page, (samePageDelta.oldScopeLines || []).concat([samePageDelta.oldLine, selRaw]), true);
          claimMatchingSegmentsOnPage(baseItem.new_page, (samePageDelta.newScopeLines || []).concat([samePageDelta.newLine]), false);
          baseItem.auto_status = 'changed';
          baseItem.reason = `In v${toVer} (Page ${baseItem.new_page}), text from v${fromVer} (Page ${baseItem.old_page}) was rewritten/shortened. Verify it satisfies your v${fromVer} comment.`;
          baseItem.effective_status = savedOverride || baseItem.auto_status;
          items.push(baseItem);
          continue;
        }
      }

      // 1. Check exact passage on the COMMENT'S OWN PAGE first (punctuation-preserving + word fallback)
      const exactSel = normalizeExactText(selRaw);

      const oldExactByPage = new Map();
      const oldWordByPage = new Map();
      let oldTotalWordOcc = 0;
      for (const pg of oldNormPages) {
        oldExactByPage.set(pg.page, countNormOccurrences(pg.exact, exactSel));
        const wCnt = countNormOccurrences(pg.norm, normSel);
        oldWordByPage.set(pg.page, wCnt);
        oldTotalWordOcc += wCnt;
      }

      const newExactByPage = new Map();
      const newWordByPage = new Map();
      let newTotalWordOcc = 0;
      let newTotalExactOcc = 0;
      for (const pg of newNormPages) {
        const eCnt = countNormOccurrences(pg.exact, exactSel);
        newExactByPage.set(pg.page, eCnt);
        newTotalExactOcc += eCnt;
        const wCnt = countNormOccurrences(pg.norm, normSel);
        newWordByPage.set(pg.page, wCnt);
        newTotalWordOcc += wCnt;
      }

      const oldExactOnPg = baseItem.old_page ? (oldExactByPage.get(baseItem.old_page) || 0) : 0;
      const newExactOnPg = baseItem.old_page ? (newExactByPage.get(baseItem.old_page) || 0) : 0;
      const oldWordOnPg = baseItem.old_page ? (oldWordByPage.get(baseItem.old_page) || 0) : 0;
      const newWordOnPg = baseItem.old_page ? (newWordByPage.get(baseItem.old_page) || 0) : 0;

      // Exact punctuation-identical match still on same page
      if (newSamePageObj && newExactOnPg > 0) {
        if (oldExactOnPg > 1 && newExactOnPg < oldExactOnPg) {
          baseItem.auto_status = 'needs_check';
          baseItem.new_page = baseItem.old_page;
          baseItem.v2_text = selRaw;
          baseItem.highlight_text = selRaw;
          baseItem.reason = `In v${fromVer} (Page ${baseItem.old_page}), this text appeared ${oldExactOnPg} times; in v${toVer} (Page ${baseItem.new_page}), ${newExactOnPg} times remain. Verify which copy changed.`;
        } else {
          baseItem.auto_status = 'not_changed';
          baseItem.new_page = baseItem.old_page;
          baseItem.moved = false;
          baseItem.v2_text = selRaw;
          baseItem.highlight_text = selRaw;
          baseItem.reason = `In v${toVer} (Page ${baseItem.new_page}), the highlighted v${fromVer} (Page ${baseItem.old_page}) text is still unchanged.`;
        }
        baseItem.effective_status = savedOverride || baseItem.auto_status;
        items.push(baseItem);
        continue;
      }

      // Same words still exist on the same page, ONLY punctuation/symbols changed (e.g. ";" -> ",")
      if (newSamePageObj && newWordOnPg > 0 && newExactOnPg === 0) {
        const pairedEditIdx = editedPairs.findIndex((p) => {
          const oSeg = oldSegs[p.oldIdx];
          return oSeg.page === baseItem.old_page && (oSeg.norm.includes(normSel) || tokenOverlapRatio(normSel, oSeg.norm) >= 0.55);
        });
        const pairedEdit = pairedEditIdx !== -1 ? editedPairs[pairedEditIdx] : null;
        if (pairedEditIdx !== -1) {
          claimedEditPairIndices.add(pairedEditIdx);
          claimedOldSegIndices.add(pairedEdit.oldIdx);
          claimedNewSegIndices.add(pairedEdit.newIdx);
        }
        baseItem.auto_status = 'changed';
        baseItem.new_page = baseItem.old_page;
        baseItem.moved = false;
        baseItem.v2_text = pairedEdit ? newSegs[pairedEdit.newIdx].text : selRaw;
        baseItem.highlight_text = pairedEdit ? newSegs[pairedEdit.newIdx].text.slice(0, 120) : selRaw;
        baseItem.reason = `Punctuation or formatting from v${fromVer} (Page ${baseItem.old_page}) was updated in v${toVer} (Page ${baseItem.new_page}).`;
        baseItem.effective_status = savedOverride || baseItem.auto_status;
        items.push(baseItem);
        continue;
      }

      // Fallback if no comment page recorded
      if (!baseItem.old_page && newTotalExactOcc > 0) {
        const anyExact = newNormPages.find((pg) => pg.exact.includes(exactSel));
        baseItem.auto_status = 'not_changed';
        baseItem.new_page = anyExact ? anyExact.page : 1;
        baseItem.v2_text = selRaw;
        baseItem.highlight_text = selRaw;
        baseItem.reason = `Highlighted v${fromVer} text still appears unchanged in v${toVer} (Page ${baseItem.new_page}).`;
        baseItem.effective_status = savedOverride || baseItem.auto_status;
        items.push(baseItem);
        continue;
      }

      // Text is gone from old_page: only mark as "moved unchanged" if another page GAINED an exact occurrence
      // (so pre-existing identical text on e.g. page 1 never masks a real removal on page 2!)
      const gainedPage = newNormPages.find((pg) => {
        if (pg.page === baseItem.old_page) return false;
        const nCnt = newExactByPage.get(pg.page) || 0;
        const oCnt = oldExactByPage.get(pg.page) || 0;
        return nCnt > oCnt;
      });
      if (gainedPage && newTotalWordOcc >= oldTotalWordOcc) {
        baseItem.auto_status = 'not_changed';
        baseItem.new_page = gainedPage.page;
        baseItem.moved = true;
        baseItem.v2_text = selRaw;
        baseItem.highlight_text = selRaw;
        baseItem.reason = `Text from v${fromVer} (Page ${baseItem.old_page}) moved unchanged to v${toVer} (Page ${gainedPage.page}).`;
        baseItem.effective_status = savedOverride || baseItem.auto_status;
        items.push(baseItem);
        continue;
      }

      // Copy on old_page was deleted while earlier copies on other pages remained unchanged
      const remainingOtherPages = newNormPages
        .filter((pg) => pg.page !== baseItem.old_page && (newWordByPage.get(pg.page) || 0) > 0)
        .map((pg) => pg.page);
      if (oldWordOnPg > 0 && newWordOnPg === 0 && newTotalWordOcc < oldTotalWordOcc && remainingOtherPages.length > 0) {
        const editedOnSamePage = editedPairs.findIndex((p) => {
          const oSeg = oldSegs[p.oldIdx];
          return oSeg.page === baseItem.old_page && (oSeg.norm.includes(normSel) || tokenOverlapRatio(normSel, oSeg.norm) >= 0.6);
        });
        if (editedOnSamePage === -1) {
          claimMatchingSegmentsOnPage(baseItem.old_page, [selRaw], true);
          baseItem.auto_status = 'changed';
          baseItem.new_page = Math.min(newDoc.totalPages || 1, baseItem.old_page || 1);
          baseItem.moved = false;
          baseItem.v2_text = `[Removed in v${toVer} — not on Page ${baseItem.old_page}]`;
          baseItem.removed_snippet = selRaw;
          baseItem.diff_parts = [{ value: selRaw, added: false, removed: true }];
          baseItem.reason = `Removed from v${fromVer} (Page ${baseItem.old_page}) in v${toVer} (copies on Page ${remainingOtherPages.join(', ')} already existed in v${fromVer}).`;
          baseItem.effective_status = savedOverride || baseItem.auto_status;
          items.push(baseItem);
          continue;
        }
      }

      // Line/entry was cleanly removed from old_page with no replacement or move elsewhere
      if (samePageDelta && samePageDelta.kind === 'removed' && oldWordOnPg > 0 && newTotalWordOcc < oldTotalWordOcc) {
        claimMatchingSegmentsOnPage(baseItem.old_page, (samePageDelta.oldScopeLines || []).concat([samePageDelta.oldLine, selRaw]), true);
        baseItem.auto_status = 'changed';
        baseItem.new_page = Math.min(newDoc.totalPages || 1, baseItem.old_page || 1);
        baseItem.moved = false;
        baseItem.v1_text = samePageDelta.oldLine || selRaw;
        baseItem.v2_text = `[Removed in v${toVer} — not on Page ${baseItem.old_page}]`;
        baseItem.removed_snippet = samePageDelta.oldLine || selRaw;
        baseItem.diff_parts = [{ value: samePageDelta.oldLine || selRaw, added: false, removed: true }];
        baseItem.reason = `Text from v${fromVer} (Page ${baseItem.old_page}) was removed in v${toVer}.`;
        baseItem.effective_status = savedOverride || baseItem.auto_status;
        items.push(baseItem);
        continue;
      }

      // Find the v1 segment containing this comment's highlighted text
      let bestOldIdx = -1;
      let bestOldOverlap = 0;
      oldSegs.forEach((oSeg, oIdx) => {
        if (oSeg.norm.includes(normSel)) {
          const score = 2 + (baseItem.old_page && oSeg.page === baseItem.old_page ? 1 : 0);
          if (score > bestOldOverlap) {
            bestOldOverlap = score;
            bestOldIdx = oIdx;
          }
        } else {
          const ov = tokenOverlapRatio(normSel, oSeg.norm);
          const bonus = baseItem.old_page && oSeg.page === baseItem.old_page ? 0.12 : 0;
          if (ov >= 0.65 && ov + bonus > bestOldOverlap) {
            bestOldOverlap = ov + bonus;
            bestOldIdx = oIdx;
          }
        }
      });

      // Check if that v1 segment was paired as an edited segment in v2
      let matchedPairIdx = -1;
      if (bestOldIdx !== -1) {
        matchedPairIdx = editedPairs.findIndex((p) => p.oldIdx === bestOldIdx);
      }

      if (matchedPairIdx !== -1) {
        const pair = editedPairs[matchedPairIdx];
        claimedEditPairIndices.add(matchedPairIdx);
        claimedOldSegIndices.add(pair.oldIdx);
        claimedNewSegIndices.add(pair.newIdx);
        const newSeg = newSegs[pair.newIdx];
        const remainingWordRatio = tokenOverlapRatio(normSel, newSeg.norm);
        const addedWords = pair.diffParts.filter((p) => p.added).map((p) => p.value.trim()).filter(Boolean);
        const removedWords = pair.diffParts.filter((p) => p.removed).map((p) => p.value.trim()).filter(Boolean);

        baseItem.new_page = newSeg.page;
        baseItem.moved = Boolean(baseItem.old_page && newSeg.page !== baseItem.old_page);
        baseItem.v2_text = newSeg.text;
        baseItem.highlight_text = addedWords.join(' ').slice(0, 120) || newSeg.text.slice(0, 120);
        baseItem.removed_snippet = removedWords.length > 0 ? removedWords.join(' ').slice(0, 140) : selRaw;

        if (remainingWordRatio === 0 && addedWords.length > 0) {
          // Highlighted text completely replaced — unambiguous edit, still note reviewer should verify meaning
          baseItem.auto_status = 'changed';
          baseItem.reason = `Text from v${fromVer} (Page ${baseItem.old_page}) was replaced in v${toVer} (Page ${newSeg.page}). Verify the new wording.`;
        } else {
          // Partial edit or some original words remain — conservative "Needs check"
          baseItem.auto_status = 'needs_check';
          baseItem.reason = remainingWordRatio > 0
            ? `Text from v${fromVer} (Page ${baseItem.old_page}) was partially edited in v${toVer} (Page ${newSeg.page}). Please verify.`
            : `Text from v${fromVer} (Page ${baseItem.old_page}) was altered or moved in v${toVer} (Page ${newSeg.page}). Please verify.`;
        }
        baseItem.effective_status = savedOverride || baseItem.auto_status;
        items.push(baseItem);
        continue;
      }

      // Check if an unlinked v2 added/edited segment has partial similarity to the comment's selected text
      let bestLooseNewIdx = -1;
      let bestLooseSim = 0;
      for (const nIdx of unmatchedNewIndices) {
        if (claimedNewSegIndices.has(nIdx)) continue;
        const ov = Math.max(
          tokenOverlapRatio(normSel, newSegs[nIdx].norm),
          segmentWordSimilarity(normSel, newSegs[nIdx].norm)
        );
        if (ov > bestLooseSim) {
          bestLooseSim = ov;
          bestLooseNewIdx = nIdx;
        }
      }

      if (bestLooseNewIdx !== -1 && bestLooseSim >= 0.32) {
        const nSeg = newSegs[bestLooseNewIdx];
        claimedNewSegIndices.add(bestLooseNewIdx);
        baseItem.new_page = nSeg.page;
        baseItem.moved = Boolean(baseItem.old_page && nSeg.page !== baseItem.old_page);
        baseItem.v2_text = nSeg.text;
        baseItem.highlight_text = nSeg.text.slice(0, 120);
        baseItem.removed_snippet = selRaw;
        baseItem.auto_status = 'needs_check';
        baseItem.reason = `Similar revised text found in v${toVer} (Page ${nSeg.page}) for v${fromVer} (Page ${baseItem.old_page}) comment — please verify.`;
        baseItem.effective_status = savedOverride || baseItem.auto_status;
        items.push(baseItem);
        continue;
      }

      // Highlighted text is completely absent in v2 with no clear replacement nearby -> Needs check
      baseItem.new_page = Math.min(newDoc.totalPages || 1, baseItem.old_page || 1);
      baseItem.removed_snippet = selRaw;
      baseItem.auto_status = 'needs_check';
      baseItem.reason = `Text from v${fromVer} (Page ${baseItem.old_page}) was removed or heavily rewritten in v${toVer}. Please verify.`;
      baseItem.effective_status = savedOverride || baseItem.auto_status;
      items.push(baseItem);
    }

    // Helper: detect PDF diacritic spacing, ligature (fi/fl), hyphen/footnote wrap, or same-page line-split artifacts
    const oldPageFlatNoSpace = new Map();
    const newPageFlatNoSpace = new Map();
    oldNormPages.forEach((pg) => {
      oldPageFlatNoSpace.set(
        pg.page,
        normalizeMergeText(String(pg.raw || '').normalize('NFKD').replace(/[\u00a8\u00b4\u02c7\u0300-\u036f]/g, '')).replace(/\s+/g, '')
      );
    });
    newNormPages.forEach((pg) => {
      newPageFlatNoSpace.set(
        pg.page,
        normalizeMergeText(String(pg.raw || '').normalize('NFKD').replace(/[\u00a8\u00b4\u02c7\u0300-\u036f]/g, '')).replace(/\s+/g, '')
      );
    });

    function compactAlphaKey(str) {
      return String(str || '')
        .normalize('NFKD')
        .replace(/[\u00a8\u00b4\u02c7\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '');
    }

    function isPdfFormattingArtifactPair(oSeg, nSeg) {
      const k1 = compactAlphaKey(oSeg.text);
      const k2 = compactAlphaKey(nSeg.text);
      // 1. Same letters/digits ignoring accent marks & spaces (e.g. "Sch¨utt" vs "Schu¨ tt", "Jos´e" vs "Jose´")
      if (k1 === k2) return true;
      // 2. Same long URL/slug wrapped 1-4 characters differently across a PDF line break
      if (!/\s/.test(oSeg.text) && !/\s/.test(nSeg.text) && k1.length >= 24 && k2.length >= 24 && Math.abs(k1.length - k2.length) <= 4 && (k1.startsWith(k2) || k2.startsWith(k1))) return true;
      // 3. Trailing hyphen / footnote superscript wrap (e.g. "Satisfac16" vs "Satisfac-")
      const stripTail = (s) => compactAlphaKey(String(s || '').replace(/(\d{1,2}|-)\s*$/, ''));
      if (stripTail(oSeg.text).length >= 12 && stripTail(oSeg.text) === stripTail(nSeg.text)) return true;
      // 4. One segment is just a re-wrapped line whose full text still exists intact on that page in the other version
      const nPageFlat = newPageFlatNoSpace.get(oSeg.page) || '';
      const oPageFlat = oldPageFlatNoSpace.get(nSeg.page) || '';
      if (nPageFlat.includes(k1) && oPageFlat.includes(k2)) return true;
      return false;
    }

    // 4. Unrequested changes in v2 ("Other changes" -> Blue)
    editedPairs.forEach((pair, pIdx) => {
      if (claimedEditPairIndices.has(pIdx)) return;
      if (claimedOldSegIndices.has(pair.oldIdx) || claimedNewSegIndices.has(pair.newIdx)) return;
      const oSeg = oldSegs[pair.oldIdx];
      const nSeg = newSegs[pair.newIdx];
      if (isPdfFormattingArtifactPair(oSeg, nSeg)) return;
      const addedWords = pair.diffParts.filter((p) => p.added).map((p) => p.value.trim()).filter(Boolean);
      const removedWords = pair.diffParts.filter((p) => p.removed).map((p) => p.value.trim()).filter(Boolean);
      items.push({
        id: 'other-edit-' + String(pIdx),
        kind: 'other',
        comment_id: null,
        category: 'Unrequested Edit',
        comment_text: null,
        author_response: null,
        author_status: null,
        old_page: oSeg.page,
        new_page: nSeg.page,
        moved: oSeg.page !== nSeg.page,
        v1_text: oSeg.text,
        v2_text: nSeg.text,
        diff_parts: pair.diffParts,
        highlight_text: addedWords.join(' ').slice(0, 140) || nSeg.text.slice(0, 140),
        removed_snippet: removedWords.length > 0 ? removedWords.join(' ').slice(0, 140) : null,
        reason: `Changed from v${fromVer} (Page ${oSeg.page}) to v${toVer} (Page ${nSeg.page}) without a linked v${fromVer} comment.`,
        auto_status: 'other_change',
        override_status: null,
        effective_status: 'other_change',
      });
    });

    pureAddedNewIndices.forEach((nIdx, idx) => {
      if (claimedNewSegIndices.has(nIdx)) return;
      const nSeg = newSegs[nIdx];
      // Skip fragments whose text already exists on that same page in v1 (just split across PDF text spans)
      const oFlat = oldPageFlatNoSpace.get(nSeg.page) || '';
      const nKey = compactAlphaKey(nSeg.text);
      if (nKey.length >= 4 && oFlat.includes(nKey)) return;
      items.push({
        id: 'other-add-' + String(idx),
        kind: 'other',
        comment_id: null,
        category: 'Unrequested Addition',
        comment_text: null,
        author_response: null,
        author_status: null,
        old_page: null,
        new_page: nSeg.page,
        moved: false,
        v1_text: null,
        v2_text: nSeg.text,
        highlight_text: nSeg.text.slice(0, 140),
        removed_snippet: null,
        reason: `Added in v${toVer} (Page ${nSeg.page}) — not present in v${fromVer} and has no v${fromVer} comment.`,
        auto_status: 'other_change',
        override_status: null,
        effective_status: 'other_change',
      });
    });

    // 5. Side margin callout chips beside merged v2 pages for removals and actions performed (v1 -> v2)
    const removedGhosts = [];
    const seenSideKeys = new Set();

    function pushSideChip(entry) {
      const pageNum = Math.min(newDoc.totalPages || 1, Math.max(1, Number(entry.page) || 1));
      const key = pageNum + '|' + (entry.kind || '') + '|' + String(entry.text || '').slice(0, 80).toLowerCase();
      if (seenSideKeys.has(key)) return;
      seenSideKeys.add(key);
      removedGhosts.push({
        page: pageNum,
        old_page: Number(entry.old_page) || pageNum,
        kind: entry.kind || 'removed',
        label: entry.label || `Removed from v${fromVer} p.${Number(entry.old_page) || pageNum}`,
        text: String(entry.text || '').slice(0, 180),
        old_text: entry.old_text ? String(entry.old_text).slice(0, 110) : null,
        new_text: entry.new_text ? String(entry.new_text).slice(0, 110) : null,
        item_id: entry.item_id || null,
        anchor_text: entry.anchor_text || null,
      });
    }

    // Include side chips for every comment-linked action done between v1 and v2
    for (const it of items) {
      if (it.kind === 'comment') {
        if (it.effective_status === 'not_changed') continue;
        const pOld = it.old_page || it.new_page || 1;
        const pNew = it.new_page || pOld;
        const diffs = Array.isArray(it.diff_parts) ? it.diff_parts : [];
        const remWords = diffs.filter((p) => p.removed).map((p) => p.value.trim()).filter(Boolean);
        const addWords = diffs.filter((p) => p.added).map((p) => p.value.trim()).filter(Boolean);

        if (it.v2_text && String(it.v2_text).startsWith('[Removed in v')) {
          pushSideChip({
            page: pNew,
            old_page: pOld,
            kind: 'removed',
            label: `Removed (v${fromVer} p.${pOld} → v${toVer})`,
            text: it.removed_snippet || it.v1_text || '',
            item_id: it.id,
          });
        } else if (remWords.length > 0 && addWords.length === 0) {
          pushSideChip({
            page: pNew,
            old_page: pOld,
            kind: 'removed',
            label: `Removed word (v${fromVer} p.${pOld} → v${toVer})`,
            text: remWords.join(' '),
            item_id: it.id,
          });
        } else if (remWords.length > 0 || addWords.length > 0) {
          const isPunct = it.v1_text && it.v2_text && normalizeMergeText(it.v1_text) === normalizeMergeText(it.v2_text);
          pushSideChip({
            page: pNew,
            old_page: pOld,
            kind: 'changed',
            label: isPunct ? `Punctuation updated (v${fromVer} → v${toVer} p.${pNew})` : `Updated (v${fromVer} → v${toVer} p.${pNew})`,
            text: `${remWords.join(' ') || it.v1_text || ''} → ${addWords.join(' ') || it.v2_text || ''}`,
            old_text: remWords.join(' ') || it.v1_text || '',
            new_text: addWords.join(' ') || it.v2_text || '',
            item_id: it.id,
          });
        } else if (it.effective_status === 'changed' && it.v1_text && it.v2_text) {
          pushSideChip({
            page: pNew,
            old_page: pOld,
            kind: 'changed',
            label: `Rewritten (v${fromVer} → v${toVer} p.${pNew})`,
            text: `${it.v1_text} → ${it.v2_text}`,
            old_text: it.v1_text,
            new_text: it.v2_text,
            item_id: it.id,
          });
        }
      } else if (it.kind === 'other') {
        const pOld = it.old_page || it.new_page || 1;
        const pNew = it.new_page || pOld;
        pushSideChip({
          page: pNew,
          old_page: pOld,
          kind: 'other',
          label: it.v1_text ? `Other edit (v${fromVer} → v${toVer} p.${pNew})` : `Added in v${toVer} (p.${pNew})`,
          text: it.v2_text || it.highlight_text || '',
          old_text: it.v1_text || null,
          new_text: it.v2_text || null,
          item_id: it.id,
        });
      }
    }

    // Plus any genuine unrequested whole-segment deletions (not PDF re-wrap noise)
    for (const oIdx of removedOldIndices) {
      if (claimedOldSegIndices.has(oIdx)) continue;
      const oSeg = oldSegs[oIdx];
      const nFlat = newPageFlatNoSpace.get(oSeg.page) || '';
      const oKey = compactAlphaKey(oSeg.text);
      if (oKey.length >= 4 && nFlat.includes(oKey)) continue;
      let anchorPage = Math.min(newDoc.totalPages || 1, oSeg.page || 1);
      let anchorText = null;
      if (oIdx > 0 && matchedOldToNew.has(oIdx - 1)) {
        const nPrev = newSegs[matchedOldToNew.get(oIdx - 1)];
        anchorPage = nPrev.page;
        anchorText = nPrev.text.slice(0, 60);
      } else if (oIdx + 1 < oldSegs.length && matchedOldToNew.has(oIdx + 1)) {
        const nNext = newSegs[matchedOldToNew.get(oIdx + 1)];
        anchorPage = nNext.page;
        anchorText = nNext.text.slice(0, 60);
      }
      pushSideChip({
        page: anchorPage,
        old_page: oSeg.page,
        kind: 'removed',
        label: `Removed from v${fromVer} (p.${oSeg.page}) — not in v${toVer}`,
        text: oSeg.text,
        anchor_text: anchorText,
      });
    }

    // Sort items by page number for tidy grouping
    items.sort((a, b) => (a.new_page || a.old_page || 9999) - (b.new_page || b.old_page || 9999));

    const counts = {
      changed: items.filter((i) => i.effective_status === 'changed').length,
      not_changed: items.filter((i) => i.effective_status === 'not_changed').length,
      needs_check: items.filter((i) => i.effective_status === 'needs_check').length,
      other_change: items.filter((i) => i.effective_status === 'other_change').length,
    };

    const noChanges = editedPairs.length === 0 && pureAddedNewIndices.length === 0 && removedOldIndices.length === 0;

    return res.json({
      paper_id: paperId,
      from_version: fromVer,
      to_version: toVer,
      from_pages: oldDoc.totalPages,
      to_pages: newDoc.totalPages,
      change_summary: newRow.change_summary || null,
      no_text: false,
      no_comments: comments.length === 0,
      no_changes: noChanges,
      counts,
      items: items.slice(0, 250),
      removedGhosts: removedGhosts.slice(0, 120),
    });
  } catch (err) {
    console.error('Version merge compare error:', err);
    return res.status(500).json({ error: 'Unable to run Version Merge right now.' });
  }
});

app.patch('/api/papers/:paperId/merge-override', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  const body = req.body || {};
  const commentId = Number(body.comment_id);
  const fromVer = Number(body.from_version);
  const toVer = Number(body.to_version);
  const rawStatus = body.override_status === null || body.override_status === undefined
    ? 'auto'
    : String(body.override_status).trim().toLowerCase();

  if (!Number.isInteger(paperId) || paperId <= 0 || !Number.isInteger(commentId) || commentId <= 0) {
    return res.status(400).json({ error: 'Invalid paper or comment ID.' });
  }
  if (!Number.isInteger(fromVer) || !Number.isInteger(toVer) || fromVer <= 0 || toVer <= 0) {
    return res.status(400).json({ error: 'Invalid version pair.' });
  }
  if (rawStatus !== 'auto' && !ALLOWED_MERGE_STATUSES.has(rawStatus)) {
    return res.status(400).json({ error: 'Invalid override status.' });
  }

  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access || access.access === 'author') {
      return res.status(403).json({ error: 'Only assigned reviewers or editors can save verification overrides.' });
    }

    const [cCheck] = await pool.execute(
      'SELECT comment_id FROM paper_comments WHERE comment_id = ? AND paper_id = ? LIMIT 1',
      [commentId, paperId]
    );
    if (cCheck.length === 0) {
      return res.status(404).json({ error: 'Comment not found for this paper.' });
    }

    if (rawStatus === 'auto') {
      await pool.execute(
        'DELETE FROM paper_comment_verifications WHERE comment_id = ? AND from_version = ? AND to_version = ?',
        [commentId, fromVer, toVer]
      );
      return res.json({ ok: true, override_status: null, message: 'Reset to automatic classification.' });
    }

    await pool.execute(
      `INSERT INTO paper_comment_verifications (paper_id, comment_id, from_version, to_version, override_status, updated_by)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE override_status = VALUES(override_status), updated_by = VALUES(updated_by), updated_at = NOW()`,
      [paperId, commentId, fromVer, toVer, rawStatus, req.session.user.user_id]
    );

    return res.json({ ok: true, override_status: rawStatus, message: 'Verification override saved.' });
  } catch (err) {
    console.error('Save merge override error:', err);
    return res.status(500).json({ error: 'Unable to save override right now.' });
  }
});

// ---------------------------------------------------------------------------
// Harper (harper.js) Offline Grammar & Spelling Checker + Per-Paper Dictionary
// ---------------------------------------------------------------------------
const HARPER_WORKER_PATH = path.join(__dirname, 'harper-worker.mjs');
let harperWorkerInstance = null;
let harperJobSeq = 0;
const harperPendingJobs = new Map();

function rejectAllHarperJobs(reason) {
  for (const [, job] of harperPendingJobs) {
    clearTimeout(job.timer);
    job.reject(new Error(reason));
  }
  harperPendingJobs.clear();
}

function getHarperWorker() {
  if (harperWorkerInstance) return harperWorkerInstance;

  const w = new Worker(HARPER_WORKER_PATH);
  w.on('message', (msg) => {
    if (!msg || typeof msg.id === 'undefined') return;
    const job = harperPendingJobs.get(msg.id);
    if (!job) return;
    harperPendingJobs.delete(msg.id);
    clearTimeout(job.timer);
    if (msg.ok) {
      job.resolve(Array.isArray(msg.lints) ? msg.lints : []);
    } else {
      job.reject(new Error(msg.error || 'Harper linter error.'));
    }
  });
  w.on('error', (err) => {
    console.error('Harper worker error:', err);
    harperWorkerInstance = null;
    rejectAllHarperJobs((err && err.message) || 'Harper worker crashed.');
  });
  w.on('exit', (code) => {
    harperWorkerInstance = null;
    if (code !== 0) {
      rejectAllHarperJobs(`Harper worker exited with code ${code}.`);
    }
  });

  harperWorkerInstance = w;
  return w;
}

function lintTextWithHarper(cleanedText, timeoutMs = 20000) {
  const worker = getHarperWorker();
  const id = ++harperJobSeq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      harperPendingJobs.delete(id);
      reject(new Error('Harper lint request timed out.'));
    }, timeoutMs);
    harperPendingJobs.set(id, { resolve, reject, timer });
    worker.postMessage({ id, text: cleanedText });
  });
}

async function shutdownHarperLinter() {
  const w = harperWorkerInstance;
  harperWorkerInstance = null;
  rejectAllHarperJobs('Harper linter shut down.');
  if (w) {
    await w.terminate().catch(() => {});
  }
}

const LANG_CLEANER_VERSION = 2;
const LT_DISABLED_CATEGORIES = ['STYLE', 'TYPOGRAPHY', 'PUNCTUATION', 'CASING', 'REDUNDANCY'];
const LT_DISABLED_CAT_SET = new Set(['STYLE', 'TYPOGRAPHY', 'PUNCTUATION', 'PUNCTUATION_STYLE', 'CASING', 'REDUNDANCY']);

function resolveSelfHostedLanguageToolUrl() {
  const raw = String(process.env.LANGUAGETOOL_URL || '').trim();
  if (!raw) {
    return {
      ok: false,
      error: 'LANGUAGETOOL_URL is not configured in backend/.env. Start Docker (docker compose up -d) or switch to Harper.',
    };
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return { ok: false, error: 'LANGUAGETOOL_URL in backend/.env is not a valid URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'LANGUAGETOOL_URL must use http or https.' };
  }
  const hostLower = parsed.hostname.toLowerCase();
  if (
    hostLower === 'api.languagetool.org' ||
    hostLower === 'languagetool.org' ||
    hostLower.endsWith('.languagetool.org') ||
    hostLower === 'languagetoolplus.com' ||
    hostLower.endsWith('.languagetoolplus.com')
  ) {
    return {
      ok: false,
      error: 'Public LanguageTool APIs are blocked to protect manuscript confidentiality. Use your self-hosted Docker URL or Harper.',
    };
  }
  if (!parsed.pathname || parsed.pathname === '/') {
    parsed.pathname = '/v2/check';
  }
  return { ok: true, url: parsed.toString() };
}

function detectPaperEnglishVariant(sampleText) {
  const text = String(sampleText || '');
  const usRegex = /\b(?:analyz(?:e|ed|es|ing)|behavio(?:r|rs|ral)|colo(?:r|rs|red|ring)|favo(?:r|rs|red|rable)|hono(?:r|rs|red|rable)|labo(?:r|rs|red)|cent(?:er|ers)|defen(?:se|ses)|offen(?:se|ses)|program(?:s|med|ming)?|organi[z](?:e|ed|es|ing|ation|ations)|model(?:ing|ed)|label(?:ed|ing)|summariz(?:e|ed|es)|realiz(?:e|ed|es)|categoriz(?:e|ed|es)|customiz(?:e|ed|es))\b/gi;
  const gbRegex = /\b(?:analys(?:e|ed|ing)|behavio(?:ur|urs|ural)|colo(?:ur|urs|ured|uring)|favo(?:ur|urs|ured|urable)|hono(?:ur|urs|ured|urable)|labo(?:ur|urs|ured)|cent(?:re|res)|defen(?:ce|ces)|offen(?:ce|ces)|programme(?:s)?|organi[s](?:e|ed|es|ing|ation|ations)|modelling|modelled|labelled|labelling|summaris(?:e|ed|es)|realis(?:e|ed|es)|categoris(?:e|ed|es)|customis(?:e|ed|es)|acknowledgement(?:s)?|judgement(?:s)?)\b/gi;
  const usCount = (text.match(usRegex) || []).length;
  const gbCount = (text.match(gbRegex) || []).length;
  return gbCount > usCount ? 'en-GB' : 'en-US';
}

function isLikelyEquationLine(line) {
  const s = String(line || '').trim();
  if (!s) return false;
  if (/\\(?:frac|sum|int|prod|alpha|beta|gamma|delta|theta|lambda|mu|sigma|omega|partial|nabla|cdot|times|leq|geq|neq|approx|infty)\b/.test(s)) {
    return true;
  }
  const mathOps = (s.match(/[=<>≤≥≠≈±×÷∑∫∏∀∃∈∉√∂∇^]/g) || []).length;
  const words = (s.match(/\b[a-z]{3,}\b/gi) || []).length;
  if (mathOps >= 2 && words <= 6) return true;
  if (/[=≈≤≥<>]/.test(s) && /\(\d{1,3}\)$/.test(s) && words <= 8) return true;
  return false;
}

function isLikelyAuthorOrAffiliationLine(line) {
  const s = String(line || '').trim();
  if (!s || s.length > 120) return false;
  if (/\b(?:University|College|Institute|Laboratory|Division|Department\s+of|Faculty\s+of|School\s+of|ORCID|Corresponding\s+author)\b/i.test(s) && !/[.!?]$/.test(s)) {
    return true;
  }
  // Short standalone person/byline row (1-3 words + optional middle initials, all capitalized)
  if (/^(?:[A-Z][a-zA-Z'’-]{1,22}\s+){1,2}(?:[A-Z](?:\.|-[A-Z]\.)\s+){0,2}[A-Z][a-zA-Z'’-]{1,24}$/.test(s)) {
    return true;
  }
  return false;
}

function stripInlineAcademicTokens(text) {
  let out = String(text || '');
  // Remove URLs, DOIs, arXiv IDs, emails
  out = out
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\bwww\.\S+/gi, ' ')
    .replace(/\bdoi:\s*\S+/gi, ' ')
    .replace(/\barXiv:\s*[\w./-]+/gi, ' ')
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, ' ');

  // Remove inline math ($...$, \(...\), \[...\]) & subscripted algebraic expressions
  out = out
    .replace(/\$\$?[^$\n]{1,160}\$\$?/g, ' ')
    .replace(/\\\[[^\]]{1,160}\\\]/g, ' ')
    .replace(/\\\([^)]{1,160}\\\)/g, ' ')
    .replace(/\b[A-Za-z]\([A-Za-z0-9,\s+-]{1,24}\)\s*[=<>≤≥≈]\s*[^\s.,;]+/g, ' ')
    .replace(/\b[A-Za-z]_[A-Za-z0-9{}]+\b/g, ' ');

  // Remove bracket & author-year inline citations and "et al."
  out = out
    .replace(/\[\s*\d+(?:\s*[-–—,]\s*\d+)*\s*\]/g, ' ')
    .replace(/\((?:(?:e\.g\.|see|cf\.|compare)\s*,?\s*)?[A-Z][A-Za-z'’-]+(?:\s+(?:and|&)\s+[A-Z][A-Za-z'’-]+|\s+et\s+al\.?)?(?:,?\s*(?:19|20)\d{2}[a-z]?(?:,\s*p{1,2}\.?\s*\d+(?:[-–]\d+)?)?)(?:\s*;\s*[^)]{1,140})*\)/g, ' ')
    .replace(/\b([A-Z][A-Za-z'’-]+)\s+et\s+al\.?/g, '$1');

  // Remove middle/first initials like "A.", "F.", "L.-J."
  out = out.replace(/(^|\s)(?:[A-Z](?:\.|-[A-Z]\.))+(?=\s+[A-Z][a-zA-Z'’-]+|\s*[,;.]|\s*$)/g, '$1');

  return out;
}

function preparePageTextDetailed(rawPageText) {
  let txt = String(rawPageText || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\uFB01/g, 'fi')
    .replace(/\uFB02/g, 'fl')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/this\s+publication\s+is\s+available[\s\S]{0,90}?from:\s*https?:\/\/\S+/gi, '\n')
    .replace(/this\s+publication\s+is\s+available\s+free\s+of\s+charge(?:\s+from:)?/gi, '\n')
    .replace(/https?:\/\/doi\.org\/\S+/gi, '\n');

  let lines = txt.split('\n').map((l) => l.replace(/[ \t]+/g, ' ').trim());

  const isPageNumberLine = (l) =>
    /^(page\s*)?\d{1,4}(\s*(?:of|\/)\s*\d{1,4})?$/i.test(l) ||
    /^[ivxlcdm]{1,6}$/i.test(l);

  const isFooterOrHeaderNoise = (l) =>
    !l ||
    /^[_.\-–—=]{5,}$/.test(l) ||
    /^(this$|publication$|is available|free$|of charge|from:?$)/i.test(l) ||
    /^(copyright\b|©|issn\b|isbn\b)/i.test(l);

  lines = lines.filter((l) => !isPageNumberLine(l) && !isFooterOrHeaderNoise(l));

  // Skip running header/footer on top or bottom edge if short non-sentence metadata
  if (lines.length >= 4 && lines[0].length <= 58 && !/[.!?]$/.test(lines[0]) && /^(chapter|section|vol\.|issue|nist|journal|conference|\d+\s+[A-Z])/i.test(lines[0])) {
    lines.shift();
  }
  if (lines.length >= 4 && lines[lines.length - 1].length <= 58 && !/[.!?]$/.test(lines[lines.length - 1]) && /^(page|vol\.|issue|\d+\s+[A-Z])/i.test(lines[lines.length - 1])) {
    lines.pop();
  }

  // Strip from a "References / Bibliography / Works Cited" heading to end of page BEFORE checking continuation density
  const bodyCandidateLines = [];
  let sawRefHeading = false;
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    if (/^(?:\d+(?:\.\d+)*\.?\s+)?(references|bibliography|works cited|literature cited)\s*:?$/i.test(line)) {
      sawRefHeading = true;
      if (bodyCandidateLines.length === 0) {
        return { text: '', skippedReason: 'references' };
      }
      break;
    }
    bodyCandidateLines.push(line);
  }

  // If no explicit heading was found, detect pure reference-list continuation pages (e.g., [17] Author...)
  if (!sawRefHeading) {
    const joinedCandidate = bodyCandidateLines.join('\n');
    const bracketEntries = (joinedCandidate.match(/(?:^|\n|\.\s+)\[\d{1,3}\]\s+[A-Z]/g) || []).length;
    const authorYearEntries = bodyCandidateLines.filter((l) => /^[A-Z][a-zA-Z'’-]+,\s+[A-Z]\./.test(l)).length;
    const bibMetaCount = (joinedCandidate.match(/\b(?:doi:\s*10\.|ISBN\b|ISSN\b|URL\s+https?:|In\s+Proceedings\s+of|Technical\s+report|pages\s+\d+[–-]\d+)\b/gi) || []).length;
    if (bracketEntries >= 3 || (authorYearEntries >= 3 && bibMetaCount >= 1) || (bracketEntries >= 2 && bibMetaCount >= 2)) {
      return { text: '', skippedReason: 'references' };
    }
  }

  // Skip equations & author/affiliation lines from remaining body lines
  const keptLines = [];
  for (let idx = 0; idx < bodyCandidateLines.length; idx += 1) {
    const line = bodyCandidateLines[idx];
    if (isLikelyEquationLine(line)) continue;
    if (isLikelyAuthorOrAffiliationLine(line)) continue;
    keptLines.push(line);
  }

  // Rejoin words hyphenated across line breaks before joining wrapped lines
  let joined = keptLines.join('\n').replace(/([A-Za-z])-\s*\n\s*([A-Za-z])/g, '$1$2');

  // Remove URLs, DOIs, emails, citations, initials, and inline equations
  joined = stripInlineAcademicTokens(joined);

  // Join wrapped lines inside paragraphs while keeping double-newline paragraph breaks & normalizing punctuation spacing
  joined = joined
    .replace(/\n{2,}/g, '\n\n')
    .replace(/([^\n])\n(?!\n)/g, '$1 ')
    .replace(/[ \t]+([,.;:!?])/g, '$1')
    .replace(/\(\s*\)/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{2,}/g, '\n\n')
    .trim();

  return { text: joined, skippedReason: null };
}

function preparePageTextForLanguageCheck(rawPageText) {
  return preparePageTextDetailed(rawPageText).text;
}

const NON_MISTAKE_KINDS = new Set([
  'READABILITY',
  'STYLE',
  'ENHANCEMENT',
  'FORMATTING',
  'REDUNDANCY',
  'REGIONALISM',
  'MISCELLANEOUS',
  'WORD CHOICE',
  'WORDCHOICE',
  'WORD ORDER',
  'WORDORDER',
  'TYPOGRAPHY',
]);

function classifyLikelyMistake({ kind, ruleId, category, matchedText, relOffset, replacements }) {
  const catUpper = String(category || '').trim().toUpperCase();
  const ruleUpper = String(ruleId || '').trim().toUpperCase();

  if (NON_MISTAKE_KINDS.has(catUpper) || LT_DISABLED_CAT_SET.has(catUpper)) {
    return false;
  }
  if (/READABILITY|STYLE|ENHANCEMENT|FORMATTING|REDUNDANCY|REGIONALISM|MISCELLANEOUS|WORD_CHOICE|WORD_ORDER/.test(ruleUpper)) {
    return false;
  }

  if (catUpper === 'CAPITALIZATION' || ruleUpper.includes('CAPITALIZATION')) {
    // Only flag genuine capitalization errors like lowercase pronoun "i"
    return matchedText === 'i';
  }

  if (kind === 'spelling') {
    const clean = String(matchedText || '').trim().replace(/^['"(\[]+|['").,;:!?\]\s]+$/g, '');
    if (!clean || clean.length <= 2) return false;
    if (/\d/.test(clean)) return false; // alphanumeric codes like dec0000083
    if (/^[A-Z0-9-]+$/.test(clean)) return false; // ALL-CAPS acronyms like NISTIR, CVPR
    if (!Array.isArray(replacements) || replacements.length === 0) return false; // unknown name with no real fix
    // Capitalized proper noun mid-sentence is almost always a name/term unless starting with lowercase typo
    if (/^[A-Z][a-z'’-]+$/.test(clean) && Number(relOffset) > 0) return false;
  }

  return true;
}

function extractSentenceSpan(fullText, offset, length) {
  const safeOff = Math.max(0, Math.min(fullText.length, Number(offset) || 0));
  const safeLen = Math.max(1, Math.min(fullText.length - safeOff, Number(length) || 1));

  let start = safeOff;
  while (start > 0) {
    const ch = fullText[start - 1];
    if (ch === '\n') break;
    if ((ch === '.' || ch === '!' || ch === '?') && /\s/.test(fullText[start] || '')) break;
    if (safeOff - start >= 180) break;
    start -= 1;
  }
  while (start < safeOff && /\s/.test(fullText[start])) start += 1;

  let end = safeOff + safeLen;
  while (end < fullText.length) {
    const ch = fullText[end];
    if (ch === '\n') break;
    end += 1;
    if (ch === '.' || ch === '!' || ch === '?') break;
    if (end - (safeOff + safeLen) >= 180) break;
  }

  const sentence = fullText.slice(start, end).trim();
  const relOffset = Math.max(0, safeOff - start);
  const relLength = Math.min(sentence.length - relOffset, safeLen);
  return { sentence, relOffset, relLength };
}

function mapHarperLintsToIssues(cleanedText, rawLints, pageNum) {
  const lints = Array.isArray(rawLints) ? rawLints : [];
  const seenOffsets = new Set();
  const issues = [];

  for (let i = 0; i < lints.length; i += 1) {
    const l = lints[i];
    const start = Number(l && l.start);
    const end = Number(l && l.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;

    const length = end - start;
    const rawSlice = cleanedText.slice(start, end);
    const matchedText = rawSlice.trim();
    if (!matchedText || matchedText.length > 420) continue;

    const lintKindRaw = String((l && l.lintKind) || 'Grammar');
    const ruleId = 'HARPER_' + lintKindRaw.replace(/[^A-Za-z0-9]+/g, '_').toUpperCase();
    const dedupeKey = start + ':' + length + ':' + ruleId;
    if (seenOffsets.has(dedupeKey)) continue;
    seenOffsets.add(dedupeKey);

    const kindLower = lintKindRaw.toLowerCase();
    const kind = (kindLower === 'spelling' || kindLower === 'typo') ? 'spelling' : 'grammar';

    const leadingTrim = rawSlice.length - rawSlice.trimStart().length;
    const exactStart = start + leadingTrim;
    const exactLen = matchedText.length;
    const { sentence, relOffset, relLength } = extractSentenceSpan(cleanedText, exactStart, exactLen);
    const replacements = Array.isArray(l && l.suggestions)
      ? l.suggestions.map((s) => String(s || '').trim()).filter(Boolean).slice(0, 3)
      : [];
    const category = String((l && l.lintKindPretty) || (kind === 'spelling' ? 'Spelling' : 'Grammar'));
    const likelyMistake = classifyLikelyMistake({
      kind,
      ruleId,
      category,
      matchedText,
      sentence,
      relOffset,
      replacements,
    });

    const shortHash = Buffer.from(`${pageNum}:${ruleId}:${exactStart}:${matchedText.slice(0, 32)}`).toString('base64url').slice(0, 18);

    issues.push({
      id: `hp-${pageNum}-${i}-${shortHash}`,
      page_number: pageNum,
      kind,
      rule_id: ruleId,
      category,
      likely_mistake: likelyMistake,
      message: String((l && l.message) || 'Check grammar or spelling.'),
      matched_text: matchedText,
      sentence,
      rel_offset: relOffset,
      rel_length: relLength,
      replacements,
    });
  }
  return issues;
}

function mapLanguageToolMatches(cleanedText, ltData, pageNum) {
  const matches = Array.isArray(ltData && ltData.matches) ? ltData.matches : [];
  const seenOffsets = new Set();
  const issues = [];

  for (let i = 0; i < matches.length; i += 1) {
    const m = matches[i];
    const catId = String((m.rule && m.rule.category && m.rule.category.id) || '').toUpperCase();
    if (LT_DISABLED_CAT_SET.has(catId)) continue;

    const offset = Number(m.offset);
    const length = Number(m.length);
    if (!Number.isFinite(offset) || !Number.isFinite(length) || length <= 0) continue;

    const rawSlice = cleanedText.slice(offset, offset + length);
    const matchedText = rawSlice.trim();
    if (!matchedText || matchedText.length > 260) continue;

    const ruleId = String((m.rule && m.rule.id) || 'LT_RULE');
    const dedupeKey = offset + ':' + length + ':' + ruleId;
    if (seenOffsets.has(dedupeKey)) continue;
    seenOffsets.add(dedupeKey);

    const issueType = String((m.rule && m.rule.issueType) || '').toLowerCase();
    const kind = (issueType === 'misspelling' || catId === 'TYPOS') ? 'spelling' : 'grammar';

    const leadingTrim = rawSlice.length - rawSlice.trimStart().length;
    const exactStart = offset + leadingTrim;
    const exactLen = matchedText.length;
    const { sentence, relOffset, relLength } = extractSentenceSpan(cleanedText, exactStart, exactLen);
    const replacements = Array.isArray(m.replacements)
      ? m.replacements.map((r) => String((r && r.value) || '').trim()).filter(Boolean).slice(0, 3)
      : [];
    const category = String((m.rule && m.rule.category && m.rule.category.name) || (kind === 'spelling' ? 'Spelling' : 'Grammar'));
    const likelyMistake = classifyLikelyMistake({
      kind,
      ruleId,
      category,
      matchedText,
      sentence,
      relOffset,
      replacements,
    });

    const shortHash = Buffer.from(`${pageNum}:${ruleId}:${exactStart}:${matchedText.slice(0, 32)}`).toString('base64url').slice(0, 18);

    issues.push({
      id: `lt-${pageNum}-${i}-${shortHash}`,
      page_number: pageNum,
      kind,
      rule_id: ruleId,
      category,
      likely_mistake: likelyMistake,
      message: String(m.shortMessage || m.message || 'Check grammar or spelling.'),
      matched_text: matchedText,
      sentence,
      rel_offset: relOffset,
      rel_length: relLength,
      replacements,
    });
  }
  return issues;
}

function filterIssuesByDictionary(issues, dictRows) {
  const dictSet = new Set(
    (dictRows || []).map((r) => String(r.term_lower || r.term || '').trim().toLowerCase()).filter(Boolean)
  );
  if (dictSet.size === 0) return issues;
  return (issues || []).filter((it) => {
    const cleanWord = String(it.matched_text || '').trim().replace(/^['"(\[]+|['").,;:!?\]\s]+$/g, '').toLowerCase();
    const rawLower = String(it.matched_text || '').trim().toLowerCase();
    return !dictSet.has(cleanWord) && !dictSet.has(rawLower);
  });
}

async function getPaperDictionaryTerms(paperId) {
  const [rows] = await pool.execute(
    'SELECT term_id, term, term_lower, created_at FROM paper_dictionary_terms WHERE paper_id = ? ORDER BY term ASC',
    [paperId]
  );
  return rows;
}

app.post('/api/papers/:paperId/language-check', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  const body = req.body || {};
  const pageNum = Number(body.page || req.query.page || 1);
  const reqVer = Number(body.version || req.query.version || 0);
  const reqEngine = String(body.engine || req.query.engine || process.env.LANGUAGE_ENGINE || 'harper').trim().toLowerCase();
  const engine = reqEngine === 'languagetool' ? 'languagetool' : 'harper';

  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }
  if (!Number.isInteger(pageNum) || pageNum < 1) {
    return res.status(400).json({ error: 'Page number must be a positive integer.' });
  }

  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access || access.access !== 'reviewer') {
      return res.status(403).json({ error: 'Only reviewers assigned to this paper can run language checks.' });
    }

    const versionNum = Number.isInteger(reqVer) && reqVer > 0
      ? reqVer
      : (Number(access.current_version) || 1);

    const [vRows] = await pool.execute(
      'SELECT version_number, file_path FROM paper_versions WHERE paper_id = ? AND version_number = ? LIMIT 1',
      [paperId, versionNum]
    );
    if (vRows.length === 0) {
      return res.status(404).json({ error: `Version v${versionNum} was not found for this paper.` });
    }

    const dictionary = await getPaperDictionaryTerms(paperId);

    // 1. Return cached issues only if they match current engine AND current cleaner version
    const [cacheRows] = await pool.execute(
      'SELECT issues_json FROM paper_language_cache WHERE paper_id = ? AND paper_version = ? AND page_number = ? LIMIT 1',
      [paperId, versionNum, pageNum]
    );
    if (cacheRows.length > 0) {
      let cached = null;
      try { cached = JSON.parse(cacheRows[0].issues_json); } catch { cached = null; }
      if (
        cached &&
        typeof cached === 'object' &&
        cached.engine === engine &&
        cached.cleanerVersion === LANG_CLEANER_VERSION
      ) {
        return res.json({
          ok: true,
          paper_id: paperId,
          version: versionNum,
          page: pageNum,
          engine,
          language_variant: cached.languageVariant || 'en-US',
          total_pages: cached.totalPages || 1,
          scanned: Boolean(cached.scanned),
          skipped_reason: cached.skippedReason || null,
          cached: true,
          issues: filterIssuesByDictionary(cached.issues || [], dictionary),
          dictionary,
        });
      }
    }

    // 2. If LanguageTool is selected, verify self-hosted configuration first
    let ltCfg = null;
    if (engine === 'languagetool') {
      ltCfg = resolveSelfHostedLanguageToolUrl();
      if (!ltCfg.ok) {
        return res.status(503).json({ error: ltCfg.error, code: 'LT_UNAVAILABLE' });
      }
    }

    // 3. Extract only the requested page's text (plus up to 5 sample pages for US/GB detection if LanguageTool)
    const safeName = path.basename(String(vRows[0].file_path || ''));
    const fullPath = path.resolve(UPLOADS_DIR, safeName);
    if (!safeName || !fullPath.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const buf = await fsp.readFile(fullPath);
    const parser = new PDFParse({ data: buf });
    let totalPages = 1;
    let rawPageText = '';
    let languageVariant = 'en-US';
    try {
      const partialPages = engine === 'languagetool'
        ? Array.from(new Set([pageNum, 1, 2, 3, 4, 5]))
        : [pageNum];
      const parsed = await parser.getText({ partial: partialPages });
      totalPages = parsed.total || 1;
      if (pageNum > totalPages) {
        return res.status(400).json({ error: `Page ${pageNum} exceeds document length (${totalPages} pages).` });
      }
      const pageObj = (parsed.pages || []).find((pg) => Number(pg.num) === pageNum);
      rawPageText = pageObj ? String(pageObj.text || '') : '';
      if (engine === 'languagetool') {
        const sampleJoined = (parsed.pages || []).map((pg) => pg.text || '').join('\n');
        languageVariant = detectPaperEnglishVariant(sampleJoined);
      }
    } finally {
      await parser.destroy().catch(() => {});
    }

    const detailed = preparePageTextDetailed(rawPageText);
    const cleanedText = detailed.text;

    if (detailed.skippedReason === 'references') {
      const payload = {
        engine,
        cleanerVersion: LANG_CLEANER_VERSION,
        languageVariant,
        scanned: false,
        skippedReason: 'references',
        totalPages,
        issues: [],
      };
      await pool.execute(
        `INSERT INTO paper_language_cache (paper_id, paper_version, page_number, issues_json)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE issues_json = VALUES(issues_json), created_at = NOW()`,
        [paperId, versionNum, pageNum, JSON.stringify(payload)]
      );
      return res.json({
        ok: true,
        paper_id: paperId,
        version: versionNum,
        page: pageNum,
        engine,
        language_variant: languageVariant,
        total_pages: totalPages,
        scanned: false,
        skipped_reason: 'references',
        cached: false,
        issues: [],
        dictionary,
      });
    }

    if (!cleanedText || cleanedText.length < 4) {
      const payload = {
        engine,
        cleanerVersion: LANG_CLEANER_VERSION,
        languageVariant,
        scanned: true,
        skippedReason: null,
        totalPages,
        issues: [],
      };
      await pool.execute(
        `INSERT INTO paper_language_cache (paper_id, paper_version, page_number, issues_json)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE issues_json = VALUES(issues_json), created_at = NOW()`,
        [paperId, versionNum, pageNum, JSON.stringify(payload)]
      );
      return res.json({
        ok: true,
        paper_id: paperId,
        version: versionNum,
        page: pageNum,
        engine,
        language_variant: languageVariant,
        total_pages: totalPages,
        scanned: true,
        skipped_reason: null,
        cached: false,
        issues: [],
        dictionary,
      });
    }

    let rawIssues = [];
    if (engine === 'languagetool') {
      let ltData;
      try {
        const formBody = new URLSearchParams({
          text: cleanedText,
          language: languageVariant,
          enabledOnly: 'false',
          disabledCategories: LT_DISABLED_CATEGORIES.join(','),
        });
        const ltRes = await fetch(ltCfg.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: formBody.toString(),
          signal: AbortSignal.timeout(15000),
        });
        if (!ltRes.ok) {
          return res.status(503).json({
            error: `Self-hosted LanguageTool server returned HTTP ${ltRes.status}. Check your Docker container.`,
            code: 'LT_UNAVAILABLE',
          });
        }
        ltData = await ltRes.json();
      } catch {
        return res.status(503).json({
          error: 'Self-hosted LanguageTool server is unavailable. Start Docker (docker compose up -d) or switch the engine dropdown to Harper (Offline).',
          code: 'LT_UNAVAILABLE',
        });
      }
      rawIssues = mapLanguageToolMatches(cleanedText, ltData, pageNum);
    } else {
      let rawLints;
      try {
        rawLints = await lintTextWithHarper(cleanedText);
      } catch (harperErr) {
        console.error('Harper lint error:', harperErr);
        return res.status(503).json({
          error: 'Local Harper grammar checker is unavailable right now.',
          code: 'HARPER_UNAVAILABLE',
        });
      }
      rawIssues = mapHarperLintsToIssues(cleanedText, rawLints, pageNum);
    }

    const cachePayload = {
      engine,
      cleanerVersion: LANG_CLEANER_VERSION,
      languageVariant,
      scanned: false,
      skippedReason: null,
      totalPages,
      issues: rawIssues,
    };
    await pool.execute(
      `INSERT INTO paper_language_cache (paper_id, paper_version, page_number, issues_json)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE issues_json = VALUES(issues_json), created_at = NOW()`,
      [paperId, versionNum, pageNum, JSON.stringify(cachePayload)]
    );

    return res.json({
      ok: true,
      paper_id: paperId,
      version: versionNum,
      page: pageNum,
      engine,
      language_variant: languageVariant,
      total_pages: totalPages,
      scanned: false,
      skipped_reason: null,
      cached: false,
      issues: filterIssuesByDictionary(rawIssues, dictionary),
      dictionary,
    });
  } catch (err) {
    console.error('Language check error:', err);
    return res.status(500).json({ error: 'Unable to run language check right now.' });
  }
});

app.get('/api/papers/:paperId/dictionary', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }
  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access || access.access !== 'reviewer') {
      return res.status(403).json({ error: 'Only assigned reviewers can access the paper dictionary.' });
    }
    const terms = await getPaperDictionaryTerms(paperId);
    return res.json({ terms });
  } catch (err) {
    console.error('Get dictionary error:', err);
    return res.status(500).json({ error: 'Unable to load paper dictionary.' });
  }
});

app.post('/api/papers/:paperId/dictionary', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  const rawTerm = String((req.body && req.body.term) || '').trim();
  const cleanTerm = rawTerm.replace(/^['"(\[]+|['").,;:!?\]\s]+$/g, '').trim();

  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }
  if (!cleanTerm || cleanTerm.length > 120) {
    return res.status(400).json({ error: 'Term must be between 1 and 120 characters.' });
  }

  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access || access.access !== 'reviewer') {
      return res.status(403).json({ error: 'Only assigned reviewers can update the paper dictionary.' });
    }
    await pool.execute(
      `INSERT IGNORE INTO paper_dictionary_terms (paper_id, term, term_lower, added_by)
       VALUES (?, ?, ?, ?)`,
      [paperId, cleanTerm, cleanTerm.toLowerCase(), req.session.user.user_id]
    );
    const terms = await getPaperDictionaryTerms(paperId);
    return res.status(201).json({ ok: true, term: cleanTerm, terms });
  } catch (err) {
    console.error('Add dictionary term error:', err);
    return res.status(500).json({ error: 'Unable to add term to dictionary.' });
  }
});

app.delete('/api/papers/:paperId/dictionary/:termId', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  const termId = Number(req.params.termId);

  if (!Number.isInteger(paperId) || paperId <= 0 || !Number.isInteger(termId) || termId <= 0) {
    return res.status(400).json({ error: 'Invalid paper or term ID.' });
  }
  try {
    const access = await canAccessPaperForComments(req.session.user, paperId);
    if (!access || access.access !== 'reviewer') {
      return res.status(403).json({ error: 'Only assigned reviewers can modify the paper dictionary.' });
    }
    await pool.execute(
      'DELETE FROM paper_dictionary_terms WHERE term_id = ? AND paper_id = ?',
      [termId, paperId]
    );
    const terms = await getPaperDictionaryTerms(paperId);
    return res.json({ ok: true, terms });
  } catch (err) {
    console.error('Delete dictionary term error:', err);
    return res.status(500).json({ error: 'Unable to remove dictionary term.' });
  }
});

// ---------------------------------------------------------------------------
// Publication Workflow Schema, Notifications, Final Approval & Publishing APIs
// ---------------------------------------------------------------------------
async function ensurePublicationSchema() {
  const [colInfo] = await pool.execute(
    `SELECT COLUMN_TYPE FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'papers' AND COLUMN_NAME = 'current_status'`
  );
  if (colInfo.length > 0 && !String(colInfo[0].COLUMN_TYPE || '').includes('ready_to_publish')) {
    await pool.execute(
      `ALTER TABLE papers MODIFY COLUMN current_status ENUM(
        'submitted',
        'under_review',
        'revision_required',
        'ready_to_publish',
        'accepted',
        'rejected',
        'published'
      ) DEFAULT 'submitted'`
    );
  }

  async function addPaperColIfMissing(col, def) {
    const [rows] = await pool.execute(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'papers' AND COLUMN_NAME = ?`,
      [col]
    );
    if (rows.length === 0) {
      await pool.execute(`ALTER TABLE papers ADD COLUMN ${def}`);
    }
  }
  async function addPaperFkIfMissing(name, sql) {
    const [rows] = await pool.execute(
      `SELECT CONSTRAINT_NAME FROM information_schema.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'papers' AND CONSTRAINT_NAME = ?`,
      [name]
    );
    if (rows.length === 0) {
      await pool.execute(sql);
    }
  }

  await addPaperColIfMissing('approved_version', 'approved_version INT NULL AFTER current_version');
  await addPaperColIfMissing('approved_by', 'approved_by INT NULL AFTER approved_version');
  await addPaperColIfMissing('approved_at', 'approved_at DATETIME NULL AFTER approved_by');
  await addPaperColIfMissing('published_version', 'published_version INT NULL AFTER approved_at');
  await addPaperColIfMissing('published_by', 'published_by INT NULL AFTER published_version');
  await addPaperColIfMissing('published_at', 'published_at DATETIME NULL AFTER published_by');
  await addPaperColIfMissing('published_authors', 'published_authors VARCHAR(400) NULL AFTER published_at');
  await addPaperColIfMissing('published_department', 'published_department VARCHAR(200) NULL AFTER published_authors');
  await addPaperColIfMissing('published_affiliations', 'published_affiliations VARCHAR(400) NULL AFTER published_department');
  await addPaperColIfMissing('published_volume', 'published_volume VARCHAR(40) NULL AFTER published_affiliations');
  await addPaperColIfMissing('published_issue', 'published_issue VARCHAR(40) NULL AFTER published_volume');
  await addPaperColIfMissing('published_doi', 'published_doi VARCHAR(150) NULL AFTER published_issue');
  await addPaperColIfMissing('published_copyright', 'published_copyright VARCHAR(255) NULL AFTER published_doi');
  await addPaperColIfMissing('editor_sendback_note', 'editor_sendback_note TEXT NULL AFTER published_copyright');
  await addPaperColIfMissing('sent_back_by', 'sent_back_by INT NULL AFTER editor_sendback_note');
  await addPaperColIfMissing('sent_back_at', 'sent_back_at DATETIME NULL AFTER sent_back_by');

  await addPaperFkIfMissing(
    'fk_papers_approved_by',
    'ALTER TABLE papers ADD CONSTRAINT fk_papers_approved_by FOREIGN KEY (approved_by) REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE'
  );
  await addPaperFkIfMissing(
    'fk_papers_published_by',
    'ALTER TABLE papers ADD CONSTRAINT fk_papers_published_by FOREIGN KEY (published_by) REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE'
  );
  await addPaperFkIfMissing(
    'fk_papers_sent_back_by',
    'ALTER TABLE papers ADD CONSTRAINT fk_papers_sent_back_by FOREIGN KEY (sent_back_by) REFERENCES users(user_id) ON DELETE SET NULL ON UPDATE CASCADE'
  );

  await pool.execute(`
    CREATE TABLE IF NOT EXISTS editorial_notifications (
      notification_id INT AUTO_INCREMENT PRIMARY KEY,
      recipient_user_id INT NOT NULL,
      paper_id INT NOT NULL,
      kind VARCHAR(40) NOT NULL DEFAULT 'ready_to_publish',
      title VARCHAR(255) NOT NULL,
      message TEXT NOT NULL,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_ed_notif_user (recipient_user_id, is_read),
      CONSTRAINT fk_ed_notif_user FOREIGN KEY (recipient_user_id) REFERENCES users(user_id) ON DELETE CASCADE,
      CONSTRAINT fk_ed_notif_paper FOREIGN KEY (paper_id) REFERENCES papers(paper_id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function sendBestEffortMail({ to, subject, text, html }) {
  try {
    const transporter = createMailTransporter();
    const fromName = (process.env.MAIL_FROM_NAME || 'The Campus Scholar').trim();
    const fromAddr = (process.env.MAIL_FROM_ADDRESS || process.env.SMTP_USER || '').trim();
    const replyTo = (process.env.MAIL_REPLY_TO || fromAddr).trim();
    const subjectPrefix = (process.env.MAIL_SUBJECT_PREFIX || '[The Campus Scholar]').trim();
    await transporter.sendMail({
      from: `"${fromName.replace(/"/g, '')}" <${fromAddr}>`,
      replyTo,
      to,
      subject: `${subjectPrefix} ${subject}`,
      text,
      html,
    });
  } catch (err) {
    console.warn('Publication notification email skipped:', err.message);
  }
}

async function notifyManagingEditorsOnApproval(paperId, paperTitle, versionNumber, reviewerName) {
  try {
    const [editors] = await pool.execute(
      `SELECT user_id, full_name, email
       FROM users
       WHERE role = 'managing_editor' AND is_active = TRUE`
    );
    const notifTitle = `Approved by Reviewer: ${paperTitle}`;
    const notifMsg = `Approved by reviewer ${reviewerName} on Version ${versionNumber}. Ready for Managing Editor review and publication.`;
    const baseUrl = `http://localhost:${PORT}`;

    for (const ed of editors) {
      await pool.execute(
        `INSERT INTO editorial_notifications (recipient_user_id, paper_id, kind, title, message)
         VALUES (?, ?, 'ready_to_publish', ?, ?)`,
        [ed.user_id, paperId, notifTitle.slice(0, 255), notifMsg]
      );

      if (ed.email) {
        await sendBestEffortMail({
          to: ed.email,
          subject: `Ready to Publish: ${paperTitle}`,
          text: [
            `Dear ${ed.full_name || 'Managing Editor'},`,
            '',
            `${reviewerName} has given Final Approval for "${paperTitle}" (Version ${versionNumber}).`,
            'The manuscript status is now "Ready to Publish".',
            '',
            `Review & Publish: ${baseUrl}/editor/publish/${paperId}`,
          ].join('\n'),
          html: `
            <div style="padding:20px;background:#F8F7F3;font-family:Arial,sans-serif;color:#222;">
              <div style="max-width:560px;margin:0 auto;background:#FFF;border:1px solid #E5E1D8;border-radius:10px;padding:24px;">
                <h2 style="margin:0 0 10px;color:#0B2545;">Manuscript Ready to Publish</h2>
                <p style="margin:0 0 12px;line-height:1.6;">
                  <strong>${escapeHtml(reviewerName)}</strong> gave Final Approval on
                  <strong>${escapeHtml(paperTitle)}</strong> (Version ${escapeHtml(String(versionNumber))}).
                </p>
                <a href="${escapeHtml(`${baseUrl}/editor/publish/${paperId}`)}"
                   style="display:inline-block;padding:10px 18px;background:#0B2545;color:#FFF;text-decoration:none;border-radius:8px;font-weight:700;">
                  Review &amp; Publish
                </a>
              </div>
            </div>
          `,
        });
      }
    }
  } catch (err) {
    console.warn('Could not dispatch Managing Editor notification:', err.message);
  }
}

// 1. Reviewer Final Approve (latest version + all comments resolved)
app.post('/api/papers/:paperId/final-approve', requireAuth, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!req.session || !req.session.user || req.session.user.role !== 'reviewer') {
    return res.status(403).json({ error: 'Only an assigned reviewer can perform final approval.' });
  }
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }
  const requestedVer =
    req.body && req.body.version !== undefined ? Number(req.body.version) : null;

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [[paper]] = await conn.execute(
      `SELECT p.paper_id, p.title, p.current_status, p.current_version
       FROM papers p
       INNER JOIN reviewers r ON r.id = p.assigned_reviewer_id
       WHERE p.paper_id = ? AND p.review_assignment_status = 'accepted'
         AND (r.user_id = ? OR r.college_email = ?)
       LIMIT 1 FOR UPDATE`,
      [paperId, req.session.user.user_id, req.session.user.email]
    );

    if (!paper) {
      await conn.rollback();
      return res.status(403).json({ error: 'You are not the accepted assigned reviewer for this paper.' });
    }
    if (paper.current_status === 'published') {
      await conn.rollback();
      return res.status(400).json({ error: 'This manuscript has already been published.' });
    }
    if (paper.current_status === 'rejected') {
      await conn.rollback();
      return res.status(400).json({ error: 'Rejected manuscripts cannot be approved.' });
    }
    if (paper.current_status === 'ready_to_publish') {
      await conn.rollback();
      return res.status(400).json({ error: 'This manuscript is already marked Ready to Publish.' });
    }

    const latestVersion = Number(paper.current_version) || 1;
    if (requestedVer && requestedVer !== latestVersion) {
      await conn.rollback();
      return res.status(400).json({
        error: `Final Approve is allowed only on the latest version (Version ${latestVersion}).`,
      });
    }

    const [[unresolved]] = await conn.execute(
      "SELECT COUNT(*) AS cnt FROM paper_comments WHERE paper_id = ? AND status <> 'resolved'",
      [paperId]
    );
    const unresolvedCount = Number(unresolved && unresolved.cnt) || 0;
    if (unresolvedCount > 0) {
      await conn.rollback();
      return res.status(400).json({
        error: `All comments must be resolved before Final Approval (${unresolvedCount} unresolved).`,
      });
    }

    await conn.execute(
      `UPDATE papers
       SET current_status = 'ready_to_publish',
           approved_version = ?,
           approved_by = ?,
           approved_at = NOW()
       WHERE paper_id = ?`,
      [latestVersion, req.session.user.user_id, paperId]
    );

    await conn.commit();

    const reviewerName = req.session.user.full_name || req.session.user.email || 'Assigned Reviewer';
    notifyManagingEditorsOnApproval(paperId, paper.title, latestVersion, reviewerName);

    return res.json({
      ok: true,
      message: `Version ${latestVersion} approved! Status set to "Ready to Publish" and Managing Editor notified.`,
      current_status: 'ready_to_publish',
      approved_version: latestVersion,
      approved_at: new Date().toISOString(),
    });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    console.error('Final approve error:', err);
    return res.status(500).json({ error: 'Unable to complete final approval right now.' });
  } finally {
    if (conn) conn.release();
  }
});

// Mark Managing Editor notifications read
app.post('/api/editor/notifications/read', requireAuth, requireManagingEditor, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    await pool.execute(
      'UPDATE editorial_notifications SET is_read = TRUE WHERE recipient_user_id = ?',
      [req.session.user.user_id]
    );
    return res.json({ ok: true });
  } catch (err) {
    console.error('Mark notifications read error:', err);
    return res.status(500).json({ error: 'Unable to clear notifications.' });
  }
});

// 2. Managing Editor Publish Screen Data
app.get('/api/editor/papers/:paperId/publish-details', requireAuth, requireManagingEditor, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }
  try {
    const [[paper]] = await pool.execute(
      `SELECT p.*,
              u.full_name AS author_name,
              u.email AS author_email,
              u.department AS author_department,
              u.institution AS author_institution,
              approver.full_name AS approved_by_name,
              publisher.full_name AS published_by_name,
              r.name AS assigned_reviewer_name
       FROM papers p
       INNER JOIN users u ON u.user_id = p.submitted_by
       LEFT JOIN users approver ON approver.user_id = p.approved_by
       LEFT JOIN users publisher ON publisher.user_id = p.published_by
       LEFT JOIN reviewers r ON r.id = p.assigned_reviewer_id
       WHERE p.paper_id = ?
       LIMIT 1`,
      [paperId]
    );
    if (!paper) {
      return res.status(404).json({ error: 'Manuscript not found.' });
    }
    const targetVer = Number(paper.approved_version) || Number(paper.current_version) || 1;
    const [[unresolved]] = await pool.execute(
      "SELECT COUNT(*) AS cnt FROM paper_comments WHERE paper_id = ? AND status <> 'resolved'",
      [paperId]
    );

    return res.json({
      paper: {
        paper_id: paper.paper_id,
        title: paper.title,
        abstract: paper.abstract,
        keywords: paper.keywords,
        subject_area: paper.subject_area,
        original_filename: paper.original_filename,
        current_status: paper.current_status,
        current_version: paper.current_version,
        approved_version: targetVer,
        approved_by_name: paper.approved_by_name || paper.assigned_reviewer_name || 'Assigned Reviewer',
        approved_at: paper.approved_at,
        published_version: paper.published_version,
        published_by_name: paper.published_by_name || null,
        published_at: paper.published_at,
        published_authors: paper.published_authors || paper.author_name || '',
        published_department: paper.published_department || paper.author_department || '',
        published_affiliations: paper.published_affiliations || paper.author_institution || '',
        published_volume: paper.published_volume || '',
        published_issue: paper.published_issue || '',
        published_doi: paper.published_doi || '',
        published_copyright: paper.published_copyright || '',
        unresolved_comment_count: Number(unresolved && unresolved.cnt) || 0,
        pdf_preview_url: `/papers/${paper.paper_id}/download?version=${targetVer}&view=1`,
      },
    });
  } catch (err) {
    console.error('Publish details error:', err);
    return res.status(500).json({ error: 'Unable to load publication details.' });
  }
});

// 3. Managing Editor Publish Action (sets Published + records publisher & timestamp)
app.post('/api/editor/papers/:paperId/publish', requireAuth, requireManagingEditor, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }

  const body = req.body || {};
  const title = String(body.title || '').trim();
  const authors = String(body.authors || '').trim();
  const department = String(body.department || '').trim();
  const affiliations = String(body.affiliations || '').trim();
  const abstract = String(body.abstract || '').trim();
  const keywords = String(body.keywords || '').trim();
  const volume = String(body.volume || '').trim().slice(0, 40);
  const issue = String(body.issue || '').trim().slice(0, 40);
  const doi = String(body.doi || '').trim().slice(0, 150);
  const copyright = String(body.copyright || '').trim().slice(0, 255);

  const checkDetails = Boolean(body.check_details);
  const checkVersion = Boolean(body.check_version);
  const checkPdf = Boolean(body.check_pdf);

  if (!title || title.length < 3 || title.length > 300) {
    return res.status(400).json({ error: 'Title is required (3 to 300 characters).' });
  }
  if (!authors || authors.length < 2 || authors.length > 400) {
    return res.status(400).json({ error: 'Authors are required (2 to 400 characters).' });
  }
  if (!department || department.length < 2 || department.length > 200) {
    return res.status(400).json({ error: 'Department is required (2 to 200 characters).' });
  }
  if (!affiliations || affiliations.length < 2 || affiliations.length > 400) {
    return res.status(400).json({ error: 'Affiliations are required (2 to 400 characters).' });
  }
  if (!abstract || abstract.length < 20 || abstract.length > 10000) {
    return res.status(400).json({ error: 'Abstract is required (20 to 10,000 characters).' });
  }
  if (!keywords || keywords.length < 2 || keywords.length > 300) {
    return res.status(400).json({ error: 'Keywords are required (2 to 300 characters).' });
  }
  if (!checkDetails || !checkVersion || !checkPdf) {
    return res.status(400).json({ error: 'Please confirm all 3 checklist items before publishing.' });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [[paper]] = await conn.execute(
      `SELECT p.*, u.email AS author_email, u.full_name AS author_name,
              approver.full_name AS approved_by_name
       FROM papers p
       INNER JOIN users u ON u.user_id = p.submitted_by
       LEFT JOIN users approver ON approver.user_id = p.approved_by
       WHERE p.paper_id = ? LIMIT 1 FOR UPDATE`,
      [paperId]
    );
    if (!paper) {
      await conn.rollback();
      return res.status(404).json({ error: 'Manuscript not found.' });
    }
    if (paper.current_status !== 'ready_to_publish') {
      await conn.rollback();
      return res.status(400).json({
        error:
          paper.current_status === 'published'
            ? 'This manuscript is already published.'
            : 'Only manuscripts with "Ready to Publish" status can be published.',
      });
    }

    const approvedVer = Number(paper.approved_version) || Number(paper.current_version) || 1;
    let storedPdfName = paper.file_path;
    const [[verRow]] = await conn.execute(
      'SELECT file_path FROM paper_versions WHERE paper_id = ? AND version_number = ? LIMIT 1',
      [paperId, approvedVer]
    );
    if (verRow && verRow.file_path) storedPdfName = verRow.file_path;

    const safeName = path.basename(String(storedPdfName || ''));
    const resolvedPath = path.resolve(UPLOADS_DIR, safeName);
    if (!safeName || !resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      await conn.rollback();
      return res.status(404).json({ error: 'Approved PDF file path is invalid.' });
    }
    const rawPdfBytes = await fsp.readFile(resolvedPath);

    // Validate shared cover-page merge succeeds before setting Published status
    const testMeta = {
      ...paper,
      title,
      abstract,
      keywords,
      published_authors: authors,
      published_department: department,
      published_affiliations: affiliations,
      published_volume: volume || null,
      published_issue: issue || null,
      published_doi: doi || null,
      published_copyright: copyright || null,
      published_version: approvedVer,
      published_at: new Date(),
    };
    await buildPublishedPdfWithCover(testMeta, rawPdfBytes);

    await conn.execute(
      `UPDATE papers
       SET title = ?,
           abstract = ?,
           keywords = ?,
           published_authors = ?,
           published_department = ?,
           published_affiliations = ?,
           published_volume = ?,
           published_issue = ?,
           published_doi = ?,
           published_copyright = ?,
           published_version = ?,
           published_by = ?,
           published_at = NOW(),
           current_status = 'published'
       WHERE paper_id = ?`,
      [
        title,
        abstract,
        keywords,
        authors,
        department,
        affiliations,
        volume || null,
        issue || null,
        doi || null,
        copyright || null,
        approvedVer,
        req.session.user.user_id,
        paperId,
      ]
    );

    await conn.execute(
      'UPDATE editorial_notifications SET is_read = TRUE WHERE paper_id = ?',
      [paperId]
    );

    await conn.commit();

    const baseUrl = `http://localhost:${PORT}`;
    if (paper.author_email) {
      sendBestEffortMail({
        to: paper.author_email,
        subject: `Published: ${title}`,
        text: [
          `Dear ${paper.author_name || 'Author'},`,
          '',
          `Congratulations! Your manuscript "${title}" (Version ${approvedVer}) has been published in The Campus Scholar.`,
          `View your published paper (login required): ${baseUrl}/published/${paperId}`,
        ].join('\n'),
        html: `
          <div style="padding:20px;background:#F8F7F3;font-family:Arial,sans-serif;color:#222;">
            <div style="max-width:560px;margin:0 auto;background:#FFF;border:1px solid #E5E1D8;border-radius:10px;padding:24px;">
              <h2 style="margin:0 0 10px;color:#0B2545;">Your Article Is Published</h2>
              <p style="margin:0 0 14px;line-height:1.6;">
                Congratulations! <strong>${escapeHtml(title)}</strong> (Version ${escapeHtml(String(approvedVer))}) is now published in The Campus Scholar.
              </p>
              <a href="${escapeHtml(`${baseUrl}/published/${paperId}`)}"
                 style="display:inline-block;padding:10px 18px;background:#0B2545;color:#FFF;text-decoration:none;border-radius:8px;font-weight:700;">
                View Published Paper
              </a>
            </div>
          </div>
        `,
      });
    }

    return res.json({
      ok: true,
      message: 'Manuscript published successfully.',
      published_url: `/published/${paperId}`,
      published_pdf_url: `/papers/${paperId}/published-pdf`,
    });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    console.error('Publish paper error:', err);
    return res.status(500).json({ error: 'Unable to publish manuscript right now.' });
  } finally {
    if (conn) conn.release();
  }
});

// 4. Managing Editor Send Back Action (requires comment)
app.post('/api/editor/papers/:paperId/send-back', requireAuth, requireManagingEditor, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).json({ error: 'Invalid paper ID.' });
  }

  const comment = String((req.body && req.body.comment) || '').trim();
  if (comment.length < 3 || comment.length > 2000) {
    return res.status(400).json({ error: 'Please enter a send-back comment (3 to 2000 characters).' });
  }

  let conn;
  try {
    conn = await pool.getConnection();
    await conn.beginTransaction();

    const [[paper]] = await conn.execute(
      `SELECT p.paper_id, p.title, p.current_status, p.current_version, p.approved_version,
              r.college_email AS reviewer_email, r.name AS reviewer_name
       FROM papers p
       LEFT JOIN reviewers r ON r.id = p.assigned_reviewer_id
       WHERE p.paper_id = ? LIMIT 1 FOR UPDATE`,
      [paperId]
    );
    if (!paper) {
      await conn.rollback();
      return res.status(404).json({ error: 'Manuscript not found.' });
    }
    if (paper.current_status !== 'ready_to_publish') {
      await conn.rollback();
      return res.status(400).json({ error: 'Only Ready to Publish manuscripts can be sent back from here.' });
    }

    const verNum = Number(paper.approved_version) || Number(paper.current_version) || 1;
    await conn.execute(
      `UPDATE papers
       SET current_status = 'under_review',
           approved_version = NULL,
           approved_by = NULL,
           approved_at = NULL,
           editor_sendback_note = ?,
           sent_back_by = ?,
           sent_back_at = NOW()
       WHERE paper_id = ?`,
      [comment, req.session.user.user_id, paperId]
    );

    // Record as an open editorial comment so Final Approve stays locked until resolved
    await conn.execute(
      `INSERT INTO paper_comments
         (paper_id, paper_version, user_id, author_role, page_number, category, comment_text, status)
       VALUES (?, ?, ?, 'managing_editor', NULL, 'Revision Required', ?, 'open')`,
      [paperId, verNum, req.session.user.user_id, `[Managing Editor Send Back] ${comment}`]
    );

    await conn.execute(
      'UPDATE editorial_notifications SET is_read = TRUE WHERE paper_id = ?',
      [paperId]
    );

    await conn.commit();

    if (paper.reviewer_email) {
      sendBestEffortMail({
        to: paper.reviewer_email,
        subject: `Returned by Managing Editor: ${paper.title}`,
        text: [
          `Dear ${paper.reviewer_name || 'Reviewer'},`,
          '',
          `The Managing Editor returned "${paper.title}" (Version ${verNum}) for additional follow-up:`,
          comment,
          '',
          `Please review and resolve this item in your Reviewer Dashboard.`,
        ].join('\n'),
        html: `
          <div style="padding:20px;background:#F8F7F3;font-family:Arial,sans-serif;color:#222;">
            <div style="max-width:560px;margin:0 auto;background:#FFF;border:1px solid #E5E1D8;border-radius:10px;padding:24px;">
              <h2 style="margin:0 0 10px;color:#0B2545;">Manuscript Sent Back for Follow-Up</h2>
              <p style="margin:0 0 10px;"><strong>${escapeHtml(paper.title)}</strong> (Version ${escapeHtml(String(verNum))}) was returned by the Managing Editor:</p>
              <blockquote style="margin:0 0 14px;padding:10px 14px;border-left:3px solid #E0A526;background:#F8F7F3;">${escapeHtml(comment)}</blockquote>
            </div>
          </div>
        `,
      });
    }

    return res.json({
      ok: true,
      message: 'Manuscript sent back to review with your comment.',
    });
  } catch (err) {
    if (conn) await conn.rollback().catch(() => {});
    console.error('Send back error:', err);
    return res.status(500).json({ error: 'Unable to send back manuscript right now.' });
  } finally {
    if (conn) conn.release();
  }
});

// 5. Published PDF (Publicly visible for published papers; prepends cover page via shared template)
app.get('/papers/:paperId/published-pdf', async (req, res) => {
  const paperId = Number(req.params.paperId);
  if (!Number.isInteger(paperId) || paperId <= 0) {
    return res.status(400).send('Invalid paper ID.');
  }
  try {
    const [[paper]] = await pool.execute(
      `SELECT p.*,
              u.full_name AS author_name,
              u.department AS author_department,
              u.institution AS author_institution
       FROM papers p
       INNER JOIN users u ON u.user_id = p.submitted_by
       WHERE p.paper_id = ? AND p.current_status = 'published'
       LIMIT 1`,
      [paperId]
    );
    if (!paper) {
      return res.status(404).send('Published paper PDF not found.');
    }

    const verNum = Number(paper.published_version) || Number(paper.approved_version) || Number(paper.current_version) || 1;
    let targetFilePath = paper.file_path;
    const [[verRow]] = await pool.execute(
      'SELECT file_path FROM paper_versions WHERE paper_id = ? AND version_number = ? LIMIT 1',
      [paperId, verNum]
    );
    if (verRow && verRow.file_path) targetFilePath = verRow.file_path;

    const safeStoredName = path.basename(String(targetFilePath || ''));
    const resolvedPath = path.resolve(UPLOADS_DIR, safeStoredName);
    if (!safeStoredName || !resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(403).send('Access denied.');
    }

    const approvedBytes = await fsp.readFile(resolvedPath);
    const mergedBuffer = await buildPublishedPdfWithCover(paper, approvedBytes);

    const isInlineView = req.query.view === '1';
    const downloadName = sanitizeDownloadHeaderFilename(
      `CampusScholar-${paper.paper_id}-v${verNum}.pdf`
    );

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    if (isInlineView) {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    }
    res.setHeader(
      'Content-Disposition',
      `${isInlineView ? 'inline' : 'attachment'}; filename="${downloadName}"`
    );
    return res.send(mergedBuffer);
  } catch (err) {
    console.error('Published PDF download error:', err);
    return res.status(500).send('Unable to generate the published PDF right now.');
  }
});

// Public / Demo Published Papers Archive API (cross-origin credentialed for frontend /papers)
app.options('/api/published-papers', (req, res) => {
  const origin = req.headers.origin;
  if (origin === FRONTEND_URL) {
    res.setHeader('Access-Control-Allow-Origin', FRONTEND_URL);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
    res.setHeader('Vary', 'Origin');
  }
  return res.status(204).end();
});

app.get('/api/published-papers', async (req, res) => {
  const origin = req.headers.origin;
  if (origin === FRONTEND_URL) {
    res.setHeader('Access-Control-Allow-Origin', FRONTEND_URL);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Cache-Control', 'private, no-store');

  try {
    const [rows] = await pool.execute(
      `SELECT p.paper_id,
              p.title,
              p.abstract,
              p.keywords,
              p.subject_area,
              COALESCE(NULLIF(p.published_authors, ''), u.full_name) AS authors,
              COALESCE(NULLIF(p.published_department, ''), u.department) AS department,
              COALESCE(NULLIF(p.published_affiliations, ''), u.institution) AS affiliations,
              p.published_volume AS volume,
              p.published_issue AS issue,
              p.published_doi AS doi,
              p.published_copyright AS copyright,
              COALESCE(p.published_version, p.approved_version, p.current_version, 1) AS published_version,
              p.published_at,
              p.approved_at
       FROM papers p
       INNER JOIN users u ON u.user_id = p.submitted_by
       WHERE p.current_status = 'published'
       ORDER BY COALESCE(p.published_at, p.updated_at) DESC, p.paper_id DESC`
    );

    const loggedIn = Boolean(req.session && req.session.user && req.session.user.user_id);
    return res.json({ loggedIn, papers: rows });
  } catch (err) {
    console.error('Published papers archive query error:', err);
    return res.status(500).json({ error: 'Unable to load published papers right now.' });
  }
});

// ---------------------------------------------------------------------------
// 404 & Error Handlers
// ---------------------------------------------------------------------------
app.use((req, res) => {
  if (wantsJson(req)) {
    return res.status(404).json({ error: 'Resource not found.' });
  }
  return res.status(404).send('Page not found.');
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  if (wantsJson(req)) {
    return res.status(500).json({ error: 'An unexpected server error occurred.' });
  }
  return res.status(500).send('An unexpected server error occurred.');
});

// ---------------------------------------------------------------------------
// Start Server
// ---------------------------------------------------------------------------
async function startServer() {
  ensureDefaultSmtpSnapshot();
  try {
    const conn = await pool.getConnection();
    await conn.ping();
    conn.release();
    console.log(
      `Connected to MySQL database "${process.env.DB_NAME || 'journalpublication'}".`
    );
    await ensureEditorialInvitationsTable();
    console.log('Verified editorial_invitations table is ready.');
    await ensureReviewAssignmentSchema();
    console.log('Verified reviewers & papers assignment columns are ready.');
    await ensurePaperCommentsSchema();
    console.log('Verified paper_comments table is ready.');
    await ensurePublicationSchema();
    console.log('Verified publication workflow schema is ready.');
    await ensureDefaultAdminUser();
  } catch (err) {
    console.warn(
      `WARNING: Could not connect to MySQL yet (${err.code || err.message}).\n` +
        'Make sure XAMPP MySQL is running and database.sql has been imported into phpMyAdmin.'
    );
  }

  // Initialize the reusable Harper WASM worker once in the background
  getHarperWorker();

  app.listen(PORT, () => {
    console.log(`The Campus Scholar server running at http://localhost:${PORT}`);
  });
}

startServer();

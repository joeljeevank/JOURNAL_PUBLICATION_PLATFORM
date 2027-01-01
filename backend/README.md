# The Campus Scholar — Author Login & Paper Submission Portal

Standalone **Node.js + Express + MySQL (XAMPP)** portal for author registration, login, PDF paper submission, and viewing/downloading your own submitted papers. Built with plain HTML, CSS, and JavaScript matching **The Campus Scholar (Madras Christian College)** design system.

## Folder Structure

```text
backend/
├── .env.example          # Environment variable template
├── .env                  # Local config (gitignored — keep private!)
├── .gitignore
├── package.json
├── database.sql          # MySQL schema (users & papers tables)
├── server.js             # Express app, auth middleware, Multer & all routes
├── README.md
├── uploads/              # Private PDF storage (NOT publicly served)
├── views/                # HTML pages served through Express routes (NOT static)
│   ├── index.html        # Home page (matches existing design)
│   ├── login.html        # Author login page
│   ├── register.html     # Author registration page
│   ├── submit.html       # Paper submission page (logged-in users only)
│   └── my-papers.html    # My Papers table (logged-in users only)
└── public/               # Static assets ONLY (CSS, JS, logo, videos, images)
    ├── css/
    │   └── styles.css
    ├── js/
    │   ├── common.js
    │   ├── home.js
    │   ├── login.js
    │   ├── register.js
    │   ├── submit.js
    │   └── my-papers.js
    └── assets/           # Logo, hero videos, subject area photos
```

## Features Included
- **Home Page (`/`)** with matching navy `#0B2545`, blue `#1F5F99`, gold `#E0A526`, off-white `#F8F7F3`, `Merriweather` headings, and `Inter` body text.
- **Author Registration (`/register`)** with client & server validation, duplicate-email rejection, `bcrypt` hashing (12 rounds), and default role `'author'`.
- **Author Login (`/login`)** with `bcrypt` verification, disabled-account (`is_active = false`) blocking, session regeneration (prevents fixation), and redirect back to `/submit`.
- **Paper Submission (`/submit`)** protected by login middleware, PDF-only check (extension + MIME + server-side `%PDF-` magic-bytes check), 10 MB limit, unique stored filename inside private `/uploads/`.
- **My Papers (`/my-papers`)** protected by login middleware, showing **only** the logged-in user's papers with coloured status badges and owner-verified PDF View/Download links.
- **Dynamic Header & Logout (`/logout`)** showing Login/Register when logged out, or user name, My Papers, Submit Paper, and Logout when logged in.

> **Security Notes**
> - `/uploads` and `/views` are **never** served via `express.static`.
> - PDFs are served only via `GET /papers/:paperId/download` after checking `WHERE paper_id = ? AND submitted_by = ?`.
> - Every SQL query uses parameterised placeholders (`?`).
> - All dynamic UI output uses `textContent` to prevent XSS.
> - Database credentials and `SESSION_SECRET` stay strictly inside `.env`.

## Step-by-Step Setup (XAMPP + phpMyAdmin + npm)

### 1. Start XAMPP
1. Open **XAMPP Control Panel**.
2. Click **Start** next to **Apache** and **MySQL** (Wait until both turn green).

### 2. Create the Database & Tables in phpMyAdmin
1. Open your browser and go to `http://localhost/phpmyadmin`.
2. Click **Import** in the top menu.
3. Click **Choose File** and select `backend/database.sql`.
4. Click **Import** (or **Go**) at the bottom.
5. Confirm that database **`journalpublication`** now exists with two tables: **`users`** and **`papers`**.

### 3. Configure `.env`
A local `backend/.env` file is already generated with a strong random `SESSION_SECRET` and default XAMPP MySQL settings:

```env
PORT=5000
NODE_ENV=development
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=journalpublication
SESSION_SECRET=<random-hex-secret>
```

If your XAMPP MySQL root account has a password, update `DB_PASSWORD` in `backend/.env`. (If recreating from `.env.example`, copy `.env.example` to `.env` and generate a secret using `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.)

### 4. Install Dependencies
```bash
cd backend
npm install
```

### 5. Run the Server
```bash
npm start
```
(Or for auto-reload during development: `npm run dev`)

### 6. Open the Website
Visit **`http://localhost:5000`** in your browser.

## Routes Reference

| Method | Route | Access | Purpose |
|---|---|---|---|
| `GET` | `/` | Public | Home page |
| `GET` | `/register` | Guest only | Registration form |
| `POST` | `/register` | Guest only | Validate, hash password, insert author |
| `GET` | `/login` | Guest only | Login form |
| `POST` | `/login` | Guest only | Verify password, check `is_active`, start session |
| `POST` / `GET` | `/logout` | Any | Destroy session & clear cookie |
| `GET` | `/api/me` | Any | Current session user info (no password hash) |
| `GET` | `/submit` | Logged in | Paper submission page |
| `POST` | `/submit` | Logged in | Validate PDF & metadata, save to `/uploads` & MySQL |
| `GET` | `/my-papers` | Logged in | My Papers page |
| `GET` | `/api/my-papers` | Logged in | JSON list of only the logged-in user's papers |
| `GET` | `/papers/:paperId/download` | Owner only | Download PDF (`?view=1` to preview inline) |

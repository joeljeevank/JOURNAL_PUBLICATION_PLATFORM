-- =====================================================================
-- The Campus Scholar — College Journal Publication Platform
-- Database: journalpublication (MySQL / MariaDB via XAMPP phpMyAdmin)
-- Tables: users, papers
-- =====================================================================

CREATE DATABASE IF NOT EXISTS journalpublication
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE journalpublication;

-- 1. Users table (stores registered authors and future role holders)
CREATE TABLE IF NOT EXISTS users (
  user_id INT PRIMARY KEY AUTO_INCREMENT,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('author', 'reviewer', 'editor', 'managing_editor', 'associate_editor', 'admin') NOT NULL DEFAULT 'author',
  phone VARCHAR(15) NULL,
  department VARCHAR(100),
  institution VARCHAR(150),
  orcid_id VARCHAR(30) NULL,
  is_active BOOLEAN DEFAULT TRUE,
  email_verified BOOLEAN DEFAULT FALSE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Papers table (stores submitted manuscripts and their PDF filename)
CREATE TABLE IF NOT EXISTS papers (
  paper_id INT PRIMARY KEY AUTO_INCREMENT,
  title VARCHAR(300) NOT NULL,
  abstract TEXT NOT NULL,
  keywords VARCHAR(300),
  subject_area VARCHAR(100),
  submitted_by INT NOT NULL,
  file_path VARCHAR(255) NOT NULL,
  original_filename VARCHAR(255),
  current_status ENUM(
    'submitted',
    'under_review',
    'revision_required',
    'ready_to_publish',
    'accepted',
    'rejected',
    'published'
  ) DEFAULT 'submitted',
  current_version INT DEFAULT 1,
  approved_version INT NULL,
  approved_by INT NULL,
  approved_at DATETIME NULL,
  published_version INT NULL,
  published_by INT NULL,
  published_at DATETIME NULL,
  published_authors VARCHAR(400) NULL,
  published_department VARCHAR(200) NULL,
  published_affiliations VARCHAR(400) NULL,
  published_volume VARCHAR(40) NULL,
  published_issue VARCHAR(40) NULL,
  published_doi VARCHAR(150) NULL,
  published_copyright VARCHAR(255) NULL,
  editor_sendback_note TEXT NULL,
  sent_back_by INT NULL,
  sent_back_at DATETIME NULL,
  submitted_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_papers_submitted_by
    FOREIGN KEY (submitted_by) REFERENCES users(user_id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Editorial Team Invitations table (accept/decline email workflow)
-- Stores SHA-256 hash of single-use invite token; passwords are NEVER stored in plain text.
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Reviewers table (managed by Managing Editor)
CREATE TABLE IF NOT EXISTS reviewers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  designation ENUM('Professor', 'Associate Professor', 'Assistant Professor', 'Other') NOT NULL,
  department VARCHAR(100) NOT NULL,
  specialization VARCHAR(200) NOT NULL,
  college_email VARCHAR(150) NOT NULL,
  phone VARCHAR(15) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_reviewers_college_email (college_email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

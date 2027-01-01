-- =====================================================================
-- Migration: Create reviewers table
-- Database: journalpublication (XAMPP / phpMyAdmin -> SQL tab)
-- =====================================================================

USE journalpublication;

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

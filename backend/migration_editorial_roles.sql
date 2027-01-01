-- =====================================================================
-- Migration: Editorial Roles & Mandatory Password Change
-- Database: journalpublication (Run once in phpMyAdmin -> SQL tab)
-- =====================================================================

USE journalpublication;

-- 1. Expand users.role ENUM while preserving all existing rows
ALTER TABLE users
  MODIFY COLUMN role ENUM(
    'author',
    'reviewer',
    'editor',
    'managing_editor',
    'associate_editor',
    'admin'
  ) NOT NULL DEFAULT 'author';

-- 2. Add users.must_change_password flag
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE
  AFTER email_verified;

-- 3. Ensure editorial_invitations has user_id FK referencing users(user_id)
-- (If your table already has user_id from database.sql, this step is already satisfied.)
ALTER TABLE editorial_invitations
  ADD COLUMN IF NOT EXISTS user_id INT NULL AFTER status;

-- Run only if the foreign key does not already exist:
-- ALTER TABLE editorial_invitations
--   ADD CONSTRAINT fk_editorial_invitations_user
--   FOREIGN KEY (user_id) REFERENCES users(user_id)
--   ON DELETE SET NULL
--   ON UPDATE CASCADE;

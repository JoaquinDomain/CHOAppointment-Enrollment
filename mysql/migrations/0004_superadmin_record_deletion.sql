-- Migration 0004: auditable soft deletion for patient records and administrators.
--
-- Patient deletion anonymises the patient row while preserving appointments,
-- consent records, status history, and audit logs. Administrator deletion keeps
-- the administrator row so historical audit records still resolve to a username,
-- but removes the account from authentication and management queries.
--
-- Every statement is guarded so this migration is safe to execute more than once.

SET NAMES utf8mb4;
SET time_zone = '+00:00';

SET @column_exists := (
  SELECT COUNT(*)
    FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 'patients'
     AND column_name = 'deleted_at'
);
SET @ddl := IF(
  @column_exists = 0,
  'ALTER TABLE patients ADD COLUMN deleted_at DATETIME(6) NULL',
  'DO 0'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists := (
  SELECT COUNT(*)
    FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 'patients'
     AND column_name = 'deleted_by'
);
SET @ddl := IF(
  @column_exists = 0,
  'ALTER TABLE patients ADD COLUMN deleted_by BIGINT UNSIGNED NULL',
  'DO 0'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists := (
  SELECT COUNT(*)
    FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 'patients'
     AND column_name = 'deletion_reason'
);
SET @ddl := IF(
  @column_exists = 0,
  'ALTER TABLE patients ADD COLUMN deletion_reason VARCHAR(500) NULL',
  'DO 0'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @index_exists := (
  SELECT COUNT(*)
    FROM information_schema.statistics
   WHERE table_schema = DATABASE()
     AND table_name = 'patients'
     AND index_name = 'idx_patients_deleted_at'
);
SET @ddl := IF(
  @index_exists = 0,
  'ALTER TABLE patients ADD INDEX idx_patients_deleted_at (deleted_at)',
  'DO 0'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @fk_exists := (
  SELECT COUNT(*)
    FROM information_schema.table_constraints
   WHERE table_schema = DATABASE()
     AND table_name = 'patients'
     AND constraint_name = 'fk_patients_deleted_by'
);
SET @ddl := IF(
  @fk_exists = 0,
  'ALTER TABLE patients ADD CONSTRAINT fk_patients_deleted_by FOREIGN KEY (deleted_by) REFERENCES administrators (id) ON DELETE SET NULL ON UPDATE RESTRICT',
  'DO 0'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists := (
  SELECT COUNT(*)
    FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 'administrators'
     AND column_name = 'deleted_at'
);
SET @ddl := IF(
  @column_exists = 0,
  'ALTER TABLE administrators ADD COLUMN deleted_at DATETIME(6) NULL',
  'DO 0'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists := (
  SELECT COUNT(*)
    FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 'administrators'
     AND column_name = 'deleted_by'
);
SET @ddl := IF(
  @column_exists = 0,
  'ALTER TABLE administrators ADD COLUMN deleted_by BIGINT UNSIGNED NULL',
  'DO 0'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @column_exists := (
  SELECT COUNT(*)
    FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 'administrators'
     AND column_name = 'deletion_reason'
);
SET @ddl := IF(
  @column_exists = 0,
  'ALTER TABLE administrators ADD COLUMN deletion_reason VARCHAR(500) NULL',
  'DO 0'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @index_exists := (
  SELECT COUNT(*)
    FROM information_schema.statistics
   WHERE table_schema = DATABASE()
     AND table_name = 'administrators'
     AND index_name = 'idx_administrators_deleted_at'
);
SET @ddl := IF(
  @index_exists = 0,
  'ALTER TABLE administrators ADD INDEX idx_administrators_deleted_at (deleted_at)',
  'DO 0'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

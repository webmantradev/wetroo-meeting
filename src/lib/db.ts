import mysql from "mysql2/promise";

declare global {
  var mysqlPool: mysql.Pool | undefined;
  var meetingSchemaReady: Promise<void> | undefined;
  var meetingSchemaVersion: number | undefined;
}

const SCHEMA_VERSION = 6;

const isProduction = process.env.NODE_ENV === "production";

// Matches includes/database.php:
//   Live (production): wetroo_datasecure (user: wetroo_admin)
//   Local (dev):       wetroodb          (user: root)
// Any explicit DB_* environment variables always take precedence.
export const db =
  global.mysqlPool ||
  mysql.createPool({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || (isProduction ? "wetroo_admin" : "root"),
    password: process.env.DB_PASSWORD ?? (isProduction ? "@N1jr2p\\S7ySG&q>x" : ""),
    database: process.env.DB_NAME || (isProduction ? "wetroo_datasecure" : "wetroodb"),
    waitForConnections: true,
    connectionLimit: 10,
    charset: "utf8mb4",
    timezone: "Z",
  });

if (process.env.NODE_ENV !== "production") {
  global.mysqlPool = db;
}

/**
 * Ensure database schema tables exist (idempotent, runs once per server process).
 */
export async function ensureDatabaseSchema() {
  if (global.meetingSchemaReady && global.meetingSchemaVersion === SCHEMA_VERSION) {
    return global.meetingSchemaReady;
  }

  global.meetingSchemaVersion = SCHEMA_VERSION;
  global.meetingSchemaReady = (async () => {
    try {
    // 1. Meetings Table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`meetings\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL UNIQUE,
        \`title\` VARCHAR(255) NOT NULL,
        \`host_name\` VARCHAR(100) NOT NULL,
        \`host_user_id\` VARCHAR(100) NOT NULL,
        \`passcode\` VARCHAR(50) DEFAULT NULL,
        \`status\` ENUM('waiting', 'active', 'ended') DEFAULT 'active',
        \`is_locked\` TINYINT(1) DEFAULT 0,
        \`whiteboard_active\` TINYINT(1) DEFAULT 0,
        \`whiteboard_collab\` TINYINT(1) DEFAULT 0,
        \`scheduled_date\` DATE DEFAULT NULL,
        \`scheduled_time\` TIME DEFAULT NULL,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX (\`meeting_id\`),
        INDEX (\`status\`),
        INDEX (\`scheduled_date\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 2. Participants Table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`participants\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL,
        \`user_id\` VARCHAR(100) NOT NULL,
        \`name\` VARCHAR(100) NOT NULL,
        \`email\` VARCHAR(255) DEFAULT NULL,
        \`role\` ENUM('host', 'cohost', 'guest') DEFAULT 'guest',
        \`is_muted\` TINYINT(1) DEFAULT 0,
        \`is_camera_off\` TINYINT(1) DEFAULT 0,
        \`hand_raised\` TINYINT(1) DEFAULT 0,
        \`status\` ENUM('waiting', 'joined', 'left') DEFAULT 'joined',
        \`joined_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        \`last_seen\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY \`unique_participant\` (\`meeting_id\`, \`user_id\`),
        INDEX (\`meeting_id\`),
        INDEX (\`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 3. Whiteboard Sessions Table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`whiteboard_sessions\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL UNIQUE,
        \`elements_json\` LONGTEXT NOT NULL,
        \`theme\` VARCHAR(50) DEFAULT 'white',
        \`collaborative\` TINYINT(1) DEFAULT 0,
        \`is_active\` TINYINT(1) DEFAULT 0,
        \`updated_by\` VARCHAR(100) DEFAULT NULL,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX (\`meeting_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 4. Chat Messages Table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`chat_messages\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL,
        \`message_id\` VARCHAR(64) NOT NULL,
        \`from_user_id\` VARCHAR(100) NOT NULL,
        \`from_name\` VARCHAR(100) NOT NULL,
        \`to_user_id\` VARCHAR(100) DEFAULT NULL,
        \`message\` TEXT DEFAULT NULL,
        \`file_url\` VARCHAR(255) DEFAULT NULL,
        \`file_name\` VARCHAR(255) DEFAULT NULL,
        \`file_size\` VARCHAR(50) DEFAULT NULL,
        \`is_system\` TINYINT(1) DEFAULT 0,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX (\`meeting_id\`),
        INDEX (\`created_at\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 5. Meeting & In-Person Notes Table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`meeting_notes\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL,
        \`notes\` LONGTEXT NOT NULL,
        \`note_type\` VARCHAR(32) DEFAULT 'meeting',
        \`updated_by\` VARCHAR(100) DEFAULT NULL,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY \`unique_note\` (\`meeting_id\`, \`note_type\`),
        INDEX (\`meeting_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 6. Polls Table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`polls\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL,
        \`question\` VARCHAR(500) NOT NULL,
        \`creator_id\` VARCHAR(100) NOT NULL,
        \`creator_name\` VARCHAR(100) NOT NULL,
        \`is_open\` TINYINT(1) DEFAULT 1,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX (\`meeting_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 7. Poll Options Table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`poll_options\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`poll_id\` INT NOT NULL,
        \`opt_index\` INT NOT NULL,
        \`option_text\` VARCHAR(255) NOT NULL,
        INDEX (\`poll_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 8. Poll Votes Table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`poll_votes\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`poll_id\` INT NOT NULL,
        \`user_id\` VARCHAR(100) NOT NULL,
        \`opt_index\` INT NOT NULL,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY \`unique_vote\` (\`poll_id\`, \`user_id\`),
        INDEX (\`poll_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 9. Ensure meetings.account_user_id column exists for account-scoped meetings
    const [accCols]: any = await db.execute(
      `SHOW COLUMNS FROM \`meetings\` LIKE 'account_user_id'`
    );
    if (!Array.isArray(accCols) || accCols.length === 0) {
      await db.execute(
        `ALTER TABLE \`meetings\` ADD COLUMN \`account_user_id\` INT DEFAULT NULL AFTER \`host_user_id\`, ADD INDEX \`idx_meetings_account_user_id\` (\`account_user_id\`)`
      );
    }

    // 10. Meeting Reviews Table (Post-meeting feedback capture)
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`meeting_reviews\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL,
        \`user_id\` INT DEFAULT NULL,
        \`reviewer_name\` VARCHAR(120) DEFAULT NULL,
        \`rating\` TINYINT NOT NULL,
        \`tags\` VARCHAR(255) DEFAULT NULL,
        \`comment\` TEXT DEFAULT NULL,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX (\`meeting_id\`),
        INDEX (\`user_id\`),
        INDEX (\`rating\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 11. AI Note Taker — Live Meeting Transcript Segments
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`meeting_transcripts\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL,
        \`speaker_name\` VARCHAR(120) NOT NULL,
        \`speaker_user_id\` VARCHAR(100) DEFAULT NULL,
        \`text\` TEXT NOT NULL,
        \`spoken_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX (\`meeting_id\`),
        INDEX (\`spoken_at\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 12. AI Note Taker — Structured AI Notes & Full Transcript
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`meeting_ai_notes\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL UNIQUE,
        \`account_user_id\` INT DEFAULT NULL,
        \`is_enabled\` TINYINT(1) DEFAULT 0,
        \`summary\` LONGTEXT DEFAULT NULL,
        \`key_points_json\` LONGTEXT DEFAULT NULL,
        \`action_items_json\` LONGTEXT DEFAULT NULL,
        \`full_transcript\` LONGTEXT DEFAULT NULL,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX (\`meeting_id\`),
        INDEX (\`account_user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 13. Google Drive OAuth Tokens (per Wetroo account)
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`meeting_gdrive_tokens\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`account_user_id\` INT NOT NULL UNIQUE,
        \`google_email\` VARCHAR(255) DEFAULT NULL,
        \`google_name\` VARCHAR(255) DEFAULT NULL,
        \`access_token\` TEXT NOT NULL,
        \`refresh_token\` TEXT DEFAULT NULL,
        \`expiry_ms\` BIGINT DEFAULT NULL,
        \`folder_id\` VARCHAR(128) DEFAULT NULL,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX (\`account_user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 14. Saved Meeting Recordings (Google Drive links + metadata)
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`meeting_recordings\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL,
        \`account_user_id\` INT DEFAULT NULL,
        \`file_name\` VARCHAR(255) NOT NULL,
        \`mime_type\` VARCHAR(100) DEFAULT 'video/webm',
        \`file_size\` BIGINT DEFAULT 0,
        \`duration_seconds\` INT DEFAULT 0,
        \`gdrive_file_id\` VARCHAR(128) DEFAULT NULL,
        \`gdrive_web_view_link\` VARCHAR(512) DEFAULT NULL,
        \`google_email\` VARCHAR(255) DEFAULT NULL,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX (\`meeting_id\`),
        INDEX (\`account_user_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // Ensure participants.email exists on existing deployments
    try {
      await db.execute(`ALTER TABLE \`participants\` ADD COLUMN \`email\` VARCHAR(255) DEFAULT NULL AFTER \`name\``);
    } catch {
      // Column already exists
    }

    // 15. Post-Meeting Recap Email Log (deduplicates emails per participant per meeting)
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`meeting_recap_emails\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL,
        \`recipient_email\` VARCHAR(255) NOT NULL,
        \`recipient_name\` VARCHAR(150) DEFAULT NULL,
        \`status\` VARCHAR(32) DEFAULT 'sent',
        \`error_message\` TEXT DEFAULT NULL,
        \`sent_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE KEY \`unique_meeting_recipient\` (\`meeting_id\`, \`recipient_email\`),
        INDEX (\`meeting_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 16. Single-use SSO tokens issued by Wetroo CRM panel
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`wetroo_meet_sso_tokens\` (
        \`token\` VARCHAR(128) NOT NULL PRIMARY KEY,
        \`user_id\` INT NOT NULL,
        \`expires_at\` BIGINT NOT NULL,
        \`used_at\` DATETIME DEFAULT NULL,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        INDEX \`idx_sso_user_id\` (\`user_id\`),
        INDEX \`idx_sso_expires_at\` (\`expires_at\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    // 17. Meeting Log / Intelligence schema extensions (v5)
    const alterStatements = [
      "ALTER TABLE `meetings` ADD COLUMN `ended_at` DATETIME DEFAULT NULL AFTER `updated_at`",
      "ALTER TABLE `meeting_ai_notes` ADD COLUMN `decisions_json` LONGTEXT DEFAULT NULL AFTER `key_points_json`",
      "ALTER TABLE `meeting_ai_notes` ADD COLUMN `topics_json` LONGTEXT DEFAULT NULL AFTER `action_items_json`",
      "ALTER TABLE `meeting_ai_notes` ADD COLUMN `sentiment_json` TEXT DEFAULT NULL AFTER `topics_json`",
      "ALTER TABLE `meeting_transcripts` ADD COLUMN `tag` VARCHAR(32) DEFAULT NULL AFTER `text`",
    ];
    for (const stmt of alterStatements) {
      try {
        await db.execute(stmt);
      } catch {
        // Column already exists
      }
    }

    // 18. Waiting Room / Host Approval Join Requests (v6)
    await db.execute(`
      CREATE TABLE IF NOT EXISTS \`meeting_join_requests\` (
        \`id\` INT AUTO_INCREMENT PRIMARY KEY,
        \`meeting_id\` VARCHAR(32) NOT NULL,
        \`request_id\` VARCHAR(64) NOT NULL UNIQUE,
        \`guest_name\` VARCHAR(150) NOT NULL,
        \`guest_email\` VARCHAR(255) DEFAULT NULL,
        \`status\` ENUM('waiting', 'approved', 'denied') DEFAULT 'waiting',
        \`approved_by\` VARCHAR(100) DEFAULT NULL,
        \`created_at\` DATETIME DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX \`idx_mjr_mid_status\` (\`meeting_id\`, \`status\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);
    } catch (err) {
      global.meetingSchemaReady = undefined;
      console.warn("Schema initialization check notice:", err);
    }
  })();

  return global.meetingSchemaReady;
}

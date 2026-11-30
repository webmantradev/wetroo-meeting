import mysql from "mysql2/promise";

declare global {
  var mysqlPool: mysql.Pool | undefined;
  var meetingSchemaReady: Promise<void> | undefined;
}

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
  if (global.meetingSchemaReady) {
    return global.meetingSchemaReady;
  }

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
    } catch (err) {
      global.meetingSchemaReady = undefined;
      console.warn("Schema initialization check notice:", err);
    }
  })();

  return global.meetingSchemaReady;
}

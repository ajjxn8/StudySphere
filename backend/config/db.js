const { Pool } = require('pg');
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');
require('dotenv').config();

let pool;
const usePostgres = process.env.DB_HOST && 
                    !process.env.DB_HOST.includes('your-rds-endpoint') && 
                    process.env.DB_HOST.trim() !== '';

if (usePostgres) {
  console.log('Connecting to PostgreSQL database at:', process.env.DB_HOST);
  pool = new Pool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT || 5432,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000
  });

  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error', err);
  });
} else {
  console.log('PostgreSQL DB_HOST not configured. Falling back to local SQLite database.');
  
  class SqlitePool {
    constructor() {
      const dbPath = path.join(__dirname, '../studysphere.db');
      const isNew = !fs.existsSync(dbPath);
      this.db = new DatabaseSync(dbPath);
      
      if (isNew) {
        this.initDb();
      } else {
        try {
          this.db.exec(`
            CREATE TABLE IF NOT EXISTS downloads (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
              video_id INTEGER NOT NULL REFERENCES videos(id) ON DELETE CASCADE,
              downloaded_at DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            CREATE INDEX IF NOT EXISTS idx_downloads_video ON downloads(video_id);
          `);
        } catch (err) {
          console.warn('Could not run sqlite migration for downloads table:', err.message);
        }
      }
    }

    on(event, callback) {
      // No-op for pg events
    }

    async query(sql, params = []) {
      let sqliteSql = sql;
      
      // Convert Postgres placeholders ($1, $2, ...) to SQLite placeholders (?)
      sqliteSql = sqliteSql.replace(/\$\d+/g, '?');
      
      // Convert ILIKE to LIKE (SQLite LIKE is case-insensitive for ASCII)
      sqliteSql = sqliteSql.replace(/\bILIKE\b/gi, 'LIKE');
      
      // Convert NOW() to datetime('now')
      sqliteSql = sqliteSql.replace(/\bNOW\(\)/gi, "datetime('now')");

      try {
        const stmt = this.db.prepare(sqliteSql);
        const trimmedSql = sqliteSql.trim().toUpperCase();
        
        const isSelect = trimmedSql.startsWith('SELECT');
        const hasReturning = trimmedSql.includes('RETURNING');
        
        if (isSelect || hasReturning) {
          const rows = stmt.all(...params);
          return { rows };
        } else {
          const result = stmt.run(...params);
          return { rows: [], lastInsertRowid: result.lastInsertRowid, changes: result.changes };
        }
      } catch (err) {
        console.error('SQLite Query Failure:', err, 'SQL:', sqliteSql, 'Params:', params);
        throw err;
      }
    }

    initDb() {
      console.log('Creating database tables in local SQLite database (studysphere.db)...');
      const schemaPath = path.join(__dirname, '../schema.sql');
      if (fs.existsSync(schemaPath)) {
        let schemaSql = fs.readFileSync(schemaPath, 'utf8');
        
        // Convert schema SQL to SQLite compatible types/defaults
        schemaSql = schemaSql.replace(/\bSERIAL PRIMARY KEY\b/gi, 'INTEGER PRIMARY KEY AUTOINCREMENT');
        schemaSql = schemaSql.replace(/\bTIMESTAMP DEFAULT NOW\(\)/gi, 'DATETIME DEFAULT CURRENT_TIMESTAMP');
        schemaSql = schemaSql.replace(/\bDEFAULT NOW\(\)/gi, 'DEFAULT CURRENT_TIMESTAMP');
        schemaSql = schemaSql.replace(/\bNOW\(\)/gi, "datetime('now')");
        
        try {
          this.db.exec(schemaSql);
          console.log('SQLite database tables initialized successfully.');
        } catch (err) {
          console.error('Error during SQLite schema execution:', err);
        }
      } else {
        console.error('schema.sql not found at:', schemaPath);
      }
    }
  }

  pool = new SqlitePool();
}

module.exports = pool;

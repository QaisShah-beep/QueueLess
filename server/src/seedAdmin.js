import 'dotenv/config';
import bcrypt from 'bcrypt';
import { pool } from './db.js';

const SALT_ROUNDS = 12;

export async function ensureInitialAdmin({ closePool = false } = {}) {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const fullName = process.env.ADMIN_NAME?.trim() || 'Platform Administrator';

  if (!email || !password) {
    console.warn('Admin seed skipped: ADMIN_EMAIL and ADMIN_PASSWORD must be set in server/.env.');
    if (closePool) await pool.end();
    return null;
  }

  try {
    const existing = await pool.query(
      'SELECT id, full_name, email, role FROM admins WHERE LOWER(email) = $1',
      [email]
    );

    if (existing.rows[0]) {
      if (closePool) console.log(`Platform admin already exists (${existing.rows[0].email}).`);
      return existing.rows[0];
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const { rows } = await pool.query(
      `INSERT INTO admins (full_name, email, password_hash, role)
       VALUES ($1, $2, $3, 'admin')
       RETURNING id, full_name, email, role, created_at`,
      [fullName, email, passwordHash]
    );

    console.log(`Initial platform admin account created: ${rows[0].email}`);
    return rows[0];
  } finally {
    if (closePool) {
      await pool.end();
    }
  }
}

// Run standalone if invoked directly via `node src/seedAdmin.js`
if (process.argv[1] && process.argv[1].endsWith('seedAdmin.js')) {
  ensureInitialAdmin({ closePool: true }).catch((err) => {
    console.error('Failed to seed admin account:', err.message);
    process.exit(1);
  });
}

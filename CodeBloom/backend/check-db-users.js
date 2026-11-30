const { Client } = require('pg');

const client = new Client({
  connectionString: process.env.DATABASE_URL || "postgresql://postgres:admin123@localhost:5432/codebloom_db"
});

async function run() {
  try {
    await client.connect();
    const res = await client.query('SELECT * FROM "user"');
    console.log('Current users in database:', res.rows);
  } catch (err) {
    console.error('Error:', err);
  } finally {
    await client.end();
  }
}

run();

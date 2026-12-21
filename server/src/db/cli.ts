import { closeDb, getDb, runMigrations } from './database.js';
import { seedDemoData } from './seed.js';

async function main() {
  const command = process.argv[2] || 'migrate';
  const db = getDb();

  try {
    if (command === 'migrate') {
      const applied = await runMigrations(db);
      console.log(
        applied.length ? `Applied migrations: ${applied.join(', ')}` : 'Database already up to date.'
      );
    } else if (command === 'seed') {
      await runMigrations(db);
      const res = await seedDemoData(db, process.argv.includes('--force'));
      console.log(
        res.seeded
          ? 'Seeded sample demonstration dataset.'
          : 'Database already populated; skipped seeding.'
      );
    } else {
      console.error(`Unknown db command: ${command}`);
      process.exitCode = 1;
    }
  } finally {
    await closeDb();
  }
}

void main();

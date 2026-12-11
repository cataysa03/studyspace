// Entry point: waits for the database, seeds demo data, starts HTTP and the lifecycle sweep timer.
const app = require('./app');
const config = require('./config');
const { pool, query } = require('./db');
const { seedDemoData } = require('./seed');
const { sweep } = require('./services/lifecycle');

async function waitForDatabase(attempts = 20) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await query('SELECT 1');
      return;
    } catch (error) {
      if (attempt >= attempts) throw error;
      console.log(`Waiting for the database (${attempt}/${attempts}): ${error.message}`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

async function main() {
  await waitForDatabase();
  if (config.seedDemoData) await seedDemoData();

  // FR13: no-shows and completed bookings are also marked when nobody is using the API.
  const timer = setInterval(() => sweep().catch((error) => console.error('[sweep]', error.message)), config.sweepIntervalMs);

  const server = app.listen(config.port, () => {
    console.log(`StudySpace API listening on port ${config.port} (time zone ${config.timeZone})`);
  });

  const shutdown = () => {
    clearInterval(timer);
    server.close(() => pool.end().then(() => process.exit(0)));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main().catch((error) => {
  console.error('Failed to start:', error);
  process.exit(1);
});

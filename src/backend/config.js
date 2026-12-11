// All runtime configuration, read once from environment variables (see docker/.env.example).
const env = process.env;

const bool = (value, fallback) => (value === undefined || value === '' ? fallback : value === 'true');
const list = (value, fallback) => (value ? value.split(',').map((s) => s.trim()).filter(Boolean) : fallback);

if (!env.SESSION_SECRET && env.NODE_ENV === 'production') {
  throw new Error('SESSION_SECRET must be set');
}

function timeZone(value) {
  const zone = value || 'Europe/Prague';
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
  } catch {
    throw new Error(`APP_TIMEZONE is not a valid IANA time zone: ${zone}`);
  }
  return zone;
}

module.exports = {
  port: Number(env.PORT ?? 3000),
  db: {
    host: env.DB_HOST ?? 'localhost',
    port: Number(env.DB_PORT ?? 5432),
    database: env.DB_NAME ?? 'studyspace',
    user: env.DB_USER ?? 'studyspace_app',
    password: env.DB_PASSWORD,
  },
  sessionSecret: env.SESSION_SECRET ?? 'local-development-secret',
  sessionTtlSeconds: 7 * 24 * 3600,
  resetTokenTtlSeconds: 3600,
  cookieSecure: bool(env.COOKIE_SECURE, false),
  corsOrigins: list(env.CORS_ORIGIN, ['http://localhost:8080']),
  frontendUrl: env.FRONTEND_URL ?? 'http://localhost:8080',
  // Library time zone: every rule about days and opening hours uses local time in this zone.
  timeZone: timeZone(env.APP_TIMEZONE),
  seedDemoData: bool(env.SEED_DEMO_DATA, false),
  demoPassword: env.DEMO_PASSWORD || null,
  rateLimitMax: Number(env.RATE_LIMIT_MAX ?? 100),
  panelRateLimitMax: Number(env.PANEL_RATE_LIMIT_MAX ?? 30),
  sweepIntervalMs: 60 * 1000,
};

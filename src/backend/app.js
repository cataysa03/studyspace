// Express application: middleware chain and routers. Started by server.js (kept separate for clarity).
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const config = require('./config');
const { query } = require('./db');
const { loadUser } = require('./middleware/auth');
const { ApiError, notFound, errorHandler } = require('./errors');

const app = express();

app.set('trust proxy', 1); // behind the backend nginx, which sets X-Forwarded-For
app.disable('x-powered-by');

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: config.corsOrigins, credentials: true, methods: ['GET', 'POST', 'PUT', 'DELETE'], maxAge: 600 }));
app.use(express.json({ limit: '50kb' }));
app.use(cookieParser());

const limiter = (windowMs, limit) => rateLimit({
  windowMs,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res, next) => next(new ApiError(429, 'too_many_requests', 'Too many requests, try again later')),
});

app.get('/health', async (req, res) => {
  await query('SELECT 1');
  res.json({ status: 'ok' });
});

app.use(loadUser);
app.use('/auth', limiter(15 * 60 * 1000, config.rateLimitMax), require('./routes/auth'));
// Guessing booking codes at the door panel is slowed down per IP address.
app.post('/panel/:room_code/:action', limiter(60 * 1000, config.panelRateLimitMax));
app.use(require('./routes/rooms'));
app.use(require('./routes/schedule'));
app.use(require('./routes/bookings'));
app.use(require('./routes/panel'));
app.use(require('./routes/stats'));

app.use((req, res, next) => next(notFound(`No route ${req.method} ${req.path}`)));
app.use(errorHandler);

module.exports = app;

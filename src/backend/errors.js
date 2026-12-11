// One error format for the whole API: { code, message }. Codes are documented in docs/openapi.yaml
// and translated to readable text by the frontend (src/frontend/js/messages.js).
class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const badRequest = (message, code = 'validation') => new ApiError(400, code, message);
const unauthorized = () => new ApiError(401, 'unauthorized', 'Sign in first');
const forbidden = (message = 'You are not allowed to do this') => new ApiError(403, 'forbidden', message);
const notFound = (message = 'Not found') => new ApiError(404, 'not_found', message);
const conflict = (code, message) => new ApiError(409, code, message);

// PostgreSQL SQLSTATE codes the application reacts to
const PG = {
  uniqueViolation: '23505',
  foreignKeyViolation: '23503',
  exclusionViolation: '23P01',
};

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof ApiError) {
    return res.status(error.status).json({ code: error.code, message: error.message });
  }
  if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
    return res.status(error.status ?? 400).json({ code: 'validation', message: 'Invalid request body' });
  }
  console.error(error);
  return res.status(500).json({ code: 'generic', message: 'Internal server error' });
}

module.exports = { ApiError, badRequest, unauthorized, forbidden, notFound, conflict, PG, errorHandler };

const express = require('express');
const { connectDatabase } = require('../database/config/db');

const app = express();

app.disable('x-powered-by');
app.use((request, response, next) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '32kb' }));
app.use('/api', async (request, response, next) => {
  try {
    await connectDatabase();
    return next();
  } catch (error) {
    console.error('Unable to connect to MongoDB for an API request.', error);
    return response.status(503).json({ success: false, error: 'DATABASE_UNAVAILABLE' });
  }
});
app.get('/api/health', (request, response) => response.json({ status: 'ok' }));
app.use('/api', require('./mongo-api.cjs'));
app.use('/api', (request, response) => response.status(404).json({ success: false, error: 'API endpoint not found.' }));
app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  const status = Number(error.status) >= 400 && Number(error.status) < 600 ? Number(error.status) : 500;
  console.error('Vercel API request failed.', error);
  return response.status(status).json({
    success: false,
    error: status < 500 ? error.message : 'SERVER_ERROR',
  });
});

module.exports = app;

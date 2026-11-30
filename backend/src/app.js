const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const errorHandler = require('./middleware/errorHandler');
const { performanceMiddleware, metricsCollector } = require('./middleware/performanceMiddleware');
const { authLimiter } = require('./middleware/rateLimiter');
const { analyticsCache, dashboardCache, leaderboardCache } = require('./utils/cache');
const prisma = require('./config/prisma');

const authRoutes = require('./routes/authRoutes');
const profileRoutes = require('./routes/profileRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');
const githubRoutes = require('./routes/githubRoutes');
const leetcodeRoutes = require('./routes/leetcodeRoutes');
const contestRoutes = require('./routes/contestRoutes');
const friendRoutes = require('./routes/friendRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const goalRoutes = require('./routes/goalRoutes');
const bookmarkRoutes = require('./routes/bookmarkRoutes');
const aiRoutes = require('./routes/aiRoutes');
const codeforcesRoutes = require('./routes/codeforcesRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const matchingRoutes = require('./routes/matchingRoutes');

const app = express();

// Performance telemetry middleware (captures P50, P95, P99, RPS, adds X-Response-Time header)
app.use(performanceMiddleware);

// Global Middleware
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());
app.use(cookieParser());
app.use(morgan('dev'));

// Comprehensive health check with database connectivity, uptime, and memory usage
app.get('/health', async (req, res) => {
  let dbStatus = 'healthy';
  try {
    await prisma.public_users.count();
  } catch (e) {
    dbStatus = 'degraded';
  }

  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    database: dbStatus,
    memory: {
      rssMb: parseFloat((process.memoryUsage().rss / 1024 / 1024).toFixed(2)),
      heapUsedMb: parseFloat((process.memoryUsage().heapUsed / 1024 / 1024).toFixed(2)),
      heapTotalMb: parseFloat((process.memoryUsage().heapTotal / 1024 / 1024).toFixed(2)),
    },
  });
});

// Telemetry & Performance Metrics API endpoint
app.get('/api/v1/metrics', (req, res) => {
  const summary = metricsCollector.getMetricsSummary();
  res.json({
    status: 'success',
    data: {
      ...summary,
      cache: {
        analytics: analyticsCache.getStats(),
        dashboard: dashboardCache.getStats(),
        leaderboard: leaderboardCache.getStats(),
      },
    },
  });
});

// API Routes
app.use('/api/v1/auth', authLimiter.middleware({ max: 50 }), authRoutes);
app.use('/api/v1/profile', profileRoutes);
app.use('/api/v1/dashboard', dashboardRoutes);
app.use('/api/v1/analytics', analyticsRoutes);
app.use('/api/v1/github', githubRoutes);
app.use('/api/v1/leetcode', leetcodeRoutes);
app.use('/api/v1/contest', contestRoutes);
app.use('/api/v1/friends', friendRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/goals', goalRoutes);
app.use('/api/v1/bookmarks', bookmarkRoutes);
app.use('/api/v1/ai', aiRoutes);
app.use('/api/v1/settings', settingsRoutes);
app.use('/api/v1/codeforces', codeforcesRoutes);
app.use('/api/v1/matching', matchingRoutes);

// Global Error Handler
app.use(errorHandler);

module.exports = app;

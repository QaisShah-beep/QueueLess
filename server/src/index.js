import 'dotenv/config';
import http from 'node:http';
import express from 'express';
import cors from 'cors';

import authRoutes from './routes/auth.js';
import businessRoutes from './routes/business.js';
import queuesRoutes from './routes/queues.js';
import tokensRoutes from './routes/tokens.js';
import publicRoutes from './routes/public.js';
import reportsRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';
import staffRoutes from './routes/staff.js';
import branchesRoutes from './routes/branches.js';
import { initSocket } from './socket.js';

if (!process.env.JWT_SECRET || !process.env.DATABASE_URL) {
  console.error('Missing JWT_SECRET or DATABASE_URL. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const app = express();
const server = http.createServer(app);

// Initialize Socket.IO
initSocket(server);

app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '50kb' }));

// Health check
app.get('/api/health', (_req, res) => res.json({ ok: true }));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/business', businessRoutes);
app.use('/api/queues', queuesRoutes);
app.use('/api/tokens', tokensRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/branches', branchesRoutes);

// 404 handler
app.use((_req, res) => res.status(404).json({ message: 'Not found.' }));

// Global error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ message: 'Something went wrong on our side. Please try again.' });
});

const port = process.env.PORT || 5000;
server.listen(port, () => console.log(`QueueLess API & Real-time Server running on http://localhost:${port}`));

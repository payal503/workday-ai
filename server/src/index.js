import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { connectDb } from './db.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import resumeRoutes from './routes/resume.js';
import mappingRoutes from './routes/mapping.js';
import historyRoutes from './routes/history.js';
import jobsRoutes from './routes/jobs.js';

async function main() {
  await connectDb();

  const app = express();

  app.use(
    cors({
      origin: config.clientOrigin === '*' ? true : config.clientOrigin,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (req, res) => {
    res.json({
      ok: true,
      service: 'workday-ai-server',
      aiProvider: config.aiProvider,
      aiModel: config.openaiModel,
      aiConfigured: Boolean(config.openaiApiKey),
    });
  });

  app.use('/api/resume', resumeRoutes);
  app.use('/api/mapping', mappingRoutes);
  app.use('/api/history', historyRoutes);
  app.use('/api/jobs', jobsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  const server = app.listen(config.port, () => {
    console.log(`api listening on http://localhost:${config.port}`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`port ${config.port} is busy - stop the other node process, then restart`);
    } else {
      console.error('server error:', err.message);
    }
    process.exit(1);
  });
}

main().catch((err) => {
  console.error('failed to start server:', err);
  process.exit(1);
});

import { Router } from 'express';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { scoreJobsWithAi } from '../services/ai.js';

const router = Router();

router.post(
  '/score',
  asyncHandler(async (req, res) => {
    const { resume, jobs } = req.body || {};

    if (!resume) throw new AppError('resume is required', 400);
    if (!Array.isArray(jobs) || !jobs.length) {
      throw new AppError('jobs must be a non-empty array', 400);
    }

    const scores = await scoreJobsWithAi(resume, jobs);

    res.json({ ok: true, scores });
  })
);

export default router;

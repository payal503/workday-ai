import { Router } from 'express';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { ApplicationHistory } from '../models/ApplicationHistory.js';

const router = Router();

const ALLOWED_STATUS = new Set([
  'parsed',
  'scanned',
  'mapped',
  'autofilled',
  'reviewed',
  'submitted',
  'failed',
]);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const limit = Math.min(Number(req.query.limit) || 20, 100);
    const sessionId = (req.query.sessionId || '').trim();
    const filter = {};
    if (sessionId) filter.sessionId = sessionId;

    const rows = await ApplicationHistory.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .select('-resumeSnapshot')
      .lean();

    res.json({ ok: true, items: rows });
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const doc = await ApplicationHistory.findById(req.params.id).lean();
    if (!doc) throw new AppError('History item not found', 404);
    res.json({ ok: true, item: doc });
  })
);

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const {
      jobUrl,
      jobTitle,
      company,
      status,
      resumeFileName,
      resumeSnapshot,
      fieldMaps,
      notes,
      sessionId,
    } = req.body || {};

    if (!jobUrl || !String(jobUrl).trim()) {
      throw new AppError('jobUrl is required', 400);
    }

    if (status && !ALLOWED_STATUS.has(status)) {
      throw new AppError(`Invalid status: ${status}`, 400);
    }

    const doc = await ApplicationHistory.create({
      jobUrl: String(jobUrl).trim(),
      jobTitle: jobTitle || '',
      company: company || '',
      status: status || 'scanned',
      resumeFileName: resumeFileName || '',
      resumeSnapshot: resumeSnapshot || null,
      fieldMaps: Array.isArray(fieldMaps) ? fieldMaps : [],
      notes: notes || '',
      sessionId: sessionId || '',
    });

    res.status(201).json({ ok: true, item: doc });
  })
);

router.patch(
  '/:id',
  asyncHandler(async (req, res) => {
    const updates = {};
    const body = req.body || {};

    for (const key of [
      'jobTitle',
      'company',
      'status',
      'notes',
      'errorMessage',
      'fieldMaps',
      'resumeSnapshot',
      'resumeFileName',
    ]) {
      if (body[key] !== undefined) updates[key] = body[key];
    }

    if (updates.status && !ALLOWED_STATUS.has(updates.status)) {
      throw new AppError(`Invalid status: ${updates.status}`, 400);
    }

    const doc = await ApplicationHistory.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!doc) throw new AppError('History item not found', 404);
    res.json({ ok: true, item: doc });
  })
);

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const doc = await ApplicationHistory.findByIdAndDelete(req.params.id);
    if (!doc) throw new AppError('History item not found', 404);
    res.json({ ok: true });
  })
);

export default router;

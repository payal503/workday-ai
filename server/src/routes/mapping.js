import { Router } from 'express';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { mapFieldsWithAi, answerCustomQuestion } from '../services/ai.js';
import { ApplicationHistory } from '../models/ApplicationHistory.js';
import { heuristicMap } from '../services/heuristicMapper.js';

const router = Router();

router.post(
  '/fields',
  asyncHandler(async (req, res) => {
    const { resume, fields, historyId, useHeuristicsFirst = true } = req.body || {};

    if (!resume) throw new AppError('resume is required', 400);
    if (!Array.isArray(fields) || !fields.length) {
      throw new AppError('fields must be a non-empty array', 400);
    }

    let mappings = [];

    if (useHeuristicsFirst) {
      const { resolved, unresolved } = heuristicMap(resume, fields);

      let aiPart = [];
      if (unresolved.length) {
        try {
          aiPart = await mapFieldsWithAi(resume, unresolved);
        } catch (err) {
          // if AI is down we still return heuristic hits
          console.warn('AI mapping failed, returning heuristics only:', err.message);
          aiPart = unresolved.map((f) => ({
            id: f.id,
            value: '',
            confidence: 0,
            source: 'skip',
            skip: true,
            reason: `AI unavailable: ${err.message}`,
          }));
        }
      }

      const byId = new Map();
      for (const row of [...resolved, ...aiPart]) {
        byId.set(row.id, row);
      }
      mappings = fields.map((f) => byId.get(f.id)).filter(Boolean);
    } else {
      mappings = await mapFieldsWithAi(resume, fields);
    }

    if (historyId) {
      try {
        await ApplicationHistory.findByIdAndUpdate(historyId, {
          status: 'mapped',
          fieldMaps: mappings.map((m) => ({
            label: fields.find((f) => f.id === m.id)?.label || m.id,
            fieldKey: m.id,
            value: m.value,
            confidence: m.confidence,
            source: m.source,
          })),
        });
      } catch (err) {
        console.warn('history update skipped:', err.message);
      }
    }

    res.json({ ok: true, mappings });
  })
);

router.post(
  '/question',
  asyncHandler(async (req, res) => {
    const { resume, question } = req.body || {};
    if (!resume || !question) {
      throw new AppError('resume and question are required', 400);
    }

    const answer = await answerCustomQuestion(resume, question);
    res.json({ ok: true, ...answer });
  })
);

export default router;

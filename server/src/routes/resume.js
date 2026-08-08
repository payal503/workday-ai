import multer from 'multer';
import { Router } from 'express';
import { config } from '../config.js';
import { asyncHandler, AppError } from '../middleware/errorHandler.js';
import { extractTextFromBuffer } from '../services/resumeParser.js';
import { parseResumeWithAi } from '../services/ai.js';
import { ApplicationHistory } from '../models/ApplicationHistory.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024 },
  fileFilter(req, file, cb) {
    const ok =
      file.mimetype === 'application/pdf' ||
      file.mimetype ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      /\.pdf$/i.test(file.originalname) ||
      /\.docx$/i.test(file.originalname);

    if (!ok) {
      return cb(new AppError('Only PDF or DOCX allowed', 400));
    }
    cb(null, true);
  },
});

const router = Router();

router.post(
  '/parse',
  upload.single('resume'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('resume file is required', 400);
    }

    const text = await extractTextFromBuffer(
      req.file.buffer,
      req.file.mimetype,
      req.file.originalname
    );

    const structured = await parseResumeWithAi(text);

    const jobUrl = (req.body.jobUrl || '').trim();
    const sessionId = (req.body.sessionId || '').trim();
    let historyId = null;

    // optional history row so the popup can keep updating the same run
    if (jobUrl || sessionId) {
      const doc = await ApplicationHistory.create({
        jobUrl: jobUrl || 'unknown',
        jobTitle: req.body.jobTitle || '',
        company: req.body.company || '',
        status: 'parsed',
        resumeFileName: req.file.originalname,
        resumeSnapshot: structured,
        sessionId,
      });
      historyId = doc._id.toString();
    }

    res.json({
      ok: true,
      historyId,
      resume: structured,
      meta: {
        fileName: req.file.originalname,
        bytes: req.file.size,
        chars: text.length,
      },
    });
  })
);

router.post(
  '/parse-text',
  asyncHandler(async (req, res) => {
    const { text, jobUrl, jobTitle, company, sessionId } = req.body || {};
    if (!text || !String(text).trim()) {
      throw new AppError('text is required', 400);
    }

    const structured = await parseResumeWithAi(String(text));
    let historyId = null;

    if (jobUrl || sessionId) {
      const doc = await ApplicationHistory.create({
        jobUrl: (jobUrl || 'unknown').trim(),
        jobTitle: jobTitle || '',
        company: company || '',
        status: 'parsed',
        resumeFileName: 'pasted.txt',
        resumeSnapshot: structured,
        sessionId: sessionId || '',
      });
      historyId = doc._id.toString();
    }

    res.json({ ok: true, historyId, resume: structured });
  })
);

export default router;

import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import { AppError } from '../middleware/errorHandler.js';

export async function extractTextFromBuffer(buffer, mimeType, fileName = '') {
  if (!buffer || !buffer.length) {
    throw new AppError('Uploaded file is empty', 400);
  }

  const lower = (fileName || '').toLowerCase();
  const isPdf =
    mimeType === 'application/pdf' || lower.endsWith('.pdf');
  const isDocx =
    mimeType ===
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    lower.endsWith('.docx');

  try {
    if (isPdf) {
      const data = await pdfParse(buffer);
      const text = (data.text || '').trim();
      if (!text) {
        throw new AppError('No text found in PDF (scanned PDFs need OCR)', 400);
      }
      return text;
    }

    if (isDocx) {
      const result = await mammoth.extractRawText({ buffer });
      const text = (result.value || '').trim();
      if (!text) {
        throw new AppError('No text found in DOCX', 400);
      }
      return text;
    }

    throw new AppError('Only PDF and DOCX resumes are supported', 400);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(`Failed to read resume: ${err.message}`, 400);
  }
}

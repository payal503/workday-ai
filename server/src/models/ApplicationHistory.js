import mongoose from 'mongoose';

const FieldMapSchema = new mongoose.Schema(
  {
    label: String,
    fieldKey: String,
    value: mongoose.Schema.Types.Mixed,
    confidence: Number,
    source: String,
  },
  { _id: false }
);

const ApplicationHistorySchema = new mongoose.Schema(
  {
    jobUrl: { type: String, required: true, trim: true },
    jobTitle: { type: String, default: '', trim: true },
    company: { type: String, default: '', trim: true },
    status: {
      type: String,
      enum: ['parsed', 'scanned', 'mapped', 'autofilled', 'reviewed', 'submitted', 'failed'],
      default: 'parsed',
    },
    resumeFileName: { type: String, default: '' },
    resumeSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    fieldMaps: { type: [FieldMapSchema], default: [] },
    notes: { type: String, default: '' },
    errorMessage: { type: String, default: '' },
    sessionId: { type: String, default: '', index: true },
  },
  { timestamps: true }
);

ApplicationHistorySchema.index({ createdAt: -1 });
ApplicationHistorySchema.index({ jobUrl: 1, createdAt: -1 });

export const ApplicationHistory = mongoose.model(
  'ApplicationHistory',
  ApplicationHistorySchema
);

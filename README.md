# Workday AI Autofill

Chrome extension (MV3) + Express API that parses resumes with AI, maps fields on Workday job forms, autofills multi-step applications, and stores run history in MongoDB Atlas.

## Stack

- Chrome extension (Manifest V3)
- Node / Express
- MongoDB Atlas
- OpenAI (resume parse + field mapping)

## Setup

### 1. Backend

```bash
cd server
copy .env.example .env
# set OPENAI_API_KEY and MONGO_URI (Atlas recommended)
npm install
npm run dev
```

Create a free MongoDB Atlas cluster, allow your IP, then paste the `mongodb+srv://...` URI into `.env`.

API defaults to `http://localhost:5050`.

### 2. Extension

1. Open `chrome://extensions`
2. Enable Developer mode
3. Load unpacked -> select the `extension` folder
4. Open the popup and set the API base URL if needed (default `http://localhost:5050`)

### 3. Demo flow

1. Open a Workday job posting (examples in the assignment PDF)
2. Upload a PDF/DOCX resume in the extension popup
3. Click Parse Resume
4. On the application form, click Scan & Autofill
5. Review mapped values, then confirm submit when ready

## Project layout

```
server/       Express API, AI services, history
extension/    MV3 popup, content scripts, filler/navigator
docs/         assignment brief
```

## Notes

- Submission only happens after user confirmation
- Do not commit real API keys or Atlas credentials
- History stores job meta + mapping summary, not raw resume files by default

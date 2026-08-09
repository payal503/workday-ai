# Workday AI - Autonomous Job Application Agent

Workday AI is a production-grade, AI-powered Chrome Extension and Node.js backend that autonomously navigates, parses, and accurately completes multi-step Workday (and supported) job applications.

## 1. Setup Instructions

### Prerequisites
- Node.js (v18+)
- Google Chrome
- OpenRouter API Key (or OpenAI API Key)

### Backend Setup
1. Open a terminal and navigate to the `server` directory:
   ```bash
   cd server
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Configure environment variables:
   - Copy `.env.example` to `.env`
   - Open `.env` and set your `OPENROUTER_API_KEY` (or `OPENAI_API_KEY` if using native OpenAI).
   - Set the model, e.g., `OPENAI_MODEL=openai/gpt-4o`.
4. Start the server:
   ```bash
   npm run dev
   ```
   The API will run locally at `http://127.0.0.1:5050`.

### Chrome Extension Setup
1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Turn on **Developer mode** (toggle switch in the top right corner).
3. Click **Load unpacked** and select the `extension` folder located in this repository.
4. Pin the **Workday AI** extension to your toolbar for easy access.

---

## 2. Architecture Design

The system relies on a hybrid Client-Server architecture utilizing the Adapter pattern for multi-platform support.

- **Client (Chrome Extension - Manifest V3):**
  - **Service Worker (`service-worker.js`):** Manages background tasks, stores the parsed resume in `chrome.storage.local`, and orchestrates API calls to bypass CORS.
  - **Content Scripts (`content.js`, `fieldFiller.js`, `navigator.js`, `formScanner.js`):** Injected directly into job portals. These scripts are responsible for reading the DOM, extracting form fields, dispatching native React synthetic events (bypassing Workday UI wrappers), and handling auto-navigation across multi-step forms.
  - **Adapters (`WorkdayAdapter.js`, etc.):** The system uses an Adapter Pattern. Each job portal has a unique DOM layout. The adapter standardizes scanning, filling, and navigating so the core logic in `content.js` remains platform-agnostic.
  - **Dashboard (`dashboard.html`):** Provides an audit log of all applied jobs and auto-fill statistics.

- **Server (Node.js / Express):**
  - **AI Service (`ai.js`):** Interfaces with OpenRouter/OpenAI. Extracts structural data from raw resume text and intelligently maps candidate data to parsed form fields.
  - **Heuristics (`heuristicMapper.js`):** A fast fallback regex-based mapping layer.
  - **Endpoints:** REST API built with Express to decouple heavy AI inference from the browser environment.

---

## 3. AI Prompting Strategy

The system utilizes specialized system prompts combined with structured JSON outputs (`response_format: { type: 'json_object' }`) to guarantee deterministic responses from the LLM.

- **Resume Parsing Prompt:** 
  The AI is provided a massive string of raw text extracted from a PDF and instructed to return a strictly typed JSON object (Name, Experience, Education, Skills). It is explicitly commanded to infer names if unseparated, normalize dates to `YYYY-MM`, and leave unknown fields empty rather than hallucinating data.
  
- **Field Mapping Prompt:**
  When mapping form fields, the AI is fed batches of fields (to respect context windows and prevent hallucinations). The prompt enforces strict rules:
  1. *Prefer exact resume facts over invented ones.*
  2. *If a field is marked `required: true` and the answer isn't in the resume, provide the safest sensible default (e.g., "LinkedIn" for "How did you hear about us?", "No" for previous employment).*
  3. *Do not include country codes in local phone number fields.*
  
  The AI outputs a confidence score (0-1) and a mapping value for each field ID. 

---

## 4. Limitations & Future Improvements

- **React Controlled Inputs:** Workday and other modern platforms heavily utilize React. Injecting values into visually hidden `<input>` fields (like radio buttons) often requires simulating complex synthetic events (`mousedown`, `click`, `input`, `change`). While the current implementation aggressively bypasses most UI wrappers, occasional UI updates by Workday may require updating the DOM query selectors in `fieldFiller.js`.
- **Complex Dropdowns:** Workday populates many of its dropdowns dynamically only *after* a user clicks them. Because the DOM scanner cannot pre-read these options, the AI sometimes has to guess an option. A safe fallback algorithm is implemented to pick the first valid option if the AI's guess fails, but this could be improved by caching known Workday dropdown options globally.
- **CAPTCHAs / Rate Limits:** Fully autonomous mode is subject to being blocked by Cloudflare or reCAPTCHA.
- **Context Windows:** Very long resumes combined with forms possessing 50+ fields could theoretically exceed token limits, though batch processing mitigates this.

---

## Demo Instructions (For Video)
To record your demo video:
1. Open the Extension popup, upload your resume PDF, and click **Parse Resume**.
2. Go to `https://nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite?q=Software+Developer`.
3. Check the **Enable Full Autonomous Mode** box in the extension popup.
4. Click on a Job Title.
5. Watch the extension automatically click Apply, map the fields, navigate across steps, and stop at the final "Review" page for your manual submission!

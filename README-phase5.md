# Phase 5 — AI integration (free providers)

## 1. Install the new package

```
cd server
npm install
```

## 2. Pick a free AI provider (choose ONE)

Add the three AI lines to `server/.env` (not `.env.example`). Enter keys yourself and never share them.

| Provider | Cost | Base URL | Key |
| --- | --- | --- | --- |
| Groq | Free tier with daily limits | `https://api.groq.com/openai/v1` | Free key at console.groq.com |
| Google Gemini | Free tier. Google may use free-tier content to improve its products | `https://generativelanguage.googleapis.com/v1beta/openai/` | Free key at aistudio.google.com |
| Ollama | Free, unlimited, runs on your PC | `http://localhost:11434/v1` | No key needed. Install Ollama, then pull a small model |

Example `.env` for Groq:

```
AI_BASE_URL=https://api.groq.com/openai/v1
AI_API_KEY=<your key>
AI_MODEL=<a model name copied from the provider's model list>
```

Free limits and model names change, so copy the model name from the provider's own page. Any OpenAI-compatible provider works.

Then restart the server: type `rs` in the nodemon terminal.

Tasks you type are sent to the provider you choose. For fully private use, pick Ollama.

## 3. Try it

- **Quick add:** type "Kal 10 baje DBMS assignment complete karna hai" and click Add with AI. A review form opens with the title, due time, priority and category filled in. Check it and save.
- **Voice:** click Speak, say the sentence, then Add with AI. Use Chrome or Edge, allow the microphone, and pick English (India) or Hindi.
- **Break down:** click Break down on a task, untick steps you don't want, and add them as a checklist on the card.
- **AI insights:** Summarize my tasks, and Suggest priorities with an Apply button for each.

## Done-check

- The sentence above creates a task due tomorrow at 10:00 in your time zone.
- With the AI lines left empty, the app shows "AI is not set up" and normal task creation still works.
- A wrong key shows a clear error, not a crash.

## API added

| Method | URL |
| --- | --- |
| POST | /api/ai/parse-task `{text}` |
| POST | /api/ai/breakdown/:taskId |
| POST | /api/ai/prioritize |
| GET | /api/ai/summary |

AI calls are limited to 40 per hour per user. Daily planning and smart recommendations arrive in Phase 9.

# LangGraph Voice Chat

A multi-tenant Node.js chatbot with streaming text, cross-chat memory, web search, website summarization and a LiveKit voice worker. React and Express share one chat API. The voice worker calls the same LangGraph workflow as the text client.

**[Open the live app](https://langgraph-voice-chat.onrender.com/)** · **[Voice demo with audio](docs/voice-demo.mp4)** · **[Web demo](docs/web-demo.mp4)** · [Setup](#local-setup) · [Workflow](#langgraph-workflow) · [Deployment](#deployment) · [License](LICENSE)

The demo runs on Render with Neon PostgreSQL, Qdrant Cloud and a separate LiveKit Cloud worker. After an idle period, allow about a minute for the web service to start. Register a demo account, open a chat and select **Voice** to use your microphone. Use sample information only. Messages and extracted preferences persist across sessions.

The 24-second voice demo uses an ElevenLabs-generated question as microphone input. It shows LiveKit connecting, captions appearing and the spoken answer being saved to the chat. Both voices were generated with [ElevenLabs](https://elevenlabs.io/).

The 42-second web recording shows registration, streaming replies, recall in a second chat, reloading saved history, Tavily search and Firecrawl summarization. It combines two browser sessions with synthetic accounts and shortened waits. The recording is silent and excludes microphone and speaker testing.

![A Tavily search with cited results in the chat interface](docs/search.png)

## Features

- **JWT Authentication & Multi-Tenancy:** Express.js backend with `bcrypt` password hashing, `HS256` JWT access tokens (`/api/auth/sign-up`, `/api/auth/sign-in`, `/api/auth/me`), and PostgreSQL + Drizzle ORM user storage.
- **Qdrant Vector Store with `group_id` Tenant Isolation:** All chats and messages are stored in a Qdrant collection (`chats`) indexed with `group_id` (`is_tenant: true`) and 768-dimensional Gemini embeddings (`gemini-embedding-2`) for semantic history recall scoped strictly to the authenticated user.
- **Cross-Chat Memory with Mem0:** Powered by `mem0ai/oss` backed by Qdrant (`user_memories`) and Gemini, recalling relevant facts across conversations and extracting durable preferences from user messages.
- **LangGraph.js Agent Orchestration & Real-Time Streaming:** Stateful graph (`StateGraph`) streaming token deltas and tool execution events over Server-Sent Events (SSE).
- **MCP Tool Integrations:**
  - **Tavily MCP** (`tavily_search`) for live web search and source citations.
  - **Firecrawl MCP** (`firecrawl_scrape`) for scraping and reading public web pages.
- **LiveKit Voice Mode with ElevenLabs STT & TTS:**
  - Real-time voice conversations via LiveKit rooms using **ElevenLabs** (`scribe_v2_realtime` for STT, `eleven_flash_v2_5` for TTS) and Silero VAD.
  - Voice turns use the same LangGraph pipeline, Mem0 memory, Qdrant embeddings, and MCP tools as text chat, and save transcripts back into the chat UI with live captions (`lk.transcription`).
  - Supports standalone terminal testing via `npm run console -w apps/voice`.
- **LangSmith Observability & Evaluation:** Automatic LangGraph tracing and an evaluation script (`npm run eval:chat -w apps/api`) using `langsmith/evaluation`.
- **ChatGPT-Style Web UI:** React 19, Tailwind CSS v4, and Shadcn/Base-UI with a persistent left sidebar of previous chats, markdown rendering, dark/light mode, and inline voice controls.

---

## LangGraph Workflow

```mermaid
flowchart TD
    START([START]) --> load_memory[load_memory<br/>Recall cross-chat facts from Mem0]
    load_memory -->|MCP tools configured| plan[plan<br/>Gemini decides whether to call tools]
    load_memory -->|No tools configured| answer[answer<br/>Stream final response with memories]
    plan -->|Has tool_calls| tools[tools<br/>Execute Tavily / Firecrawl MCP]
    plan -->|No tool_calls| answer
    tools -->|toolRounds < 2| plan
    tools -->|toolRounds >= 2| answer
    answer --> END([END])
```

---

## Monorepo Structure

```text
.
├── apps/
│   ├── api/      # Express API, JWT auth, Drizzle/Postgres, Qdrant, Mem0, LangGraph, MCP tools
│   ├── voice/    # LiveKit Agents worker (ElevenLabs STT/TTS + Silero VAD)
│   └── web/      # React + Vite + Tailwind + Shadcn frontend
├── docker-compose.yaml
├── .env.example
└── LICENSE
```

---

## Prerequisites

- **Node.js 24+** and **npm**
- **Docker** (for local PostgreSQL and Qdrant) or a **Qdrant Cloud Free Tier** cluster
- API keys for:
  - **Google Gemini** (`GEMINI_API_KEY`)
  - **Tavily** (`TAVILY_API_KEY`) and **Firecrawl** (`FIRECRAWL_API_KEY`) for MCP tools
  - **LiveKit** (`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`) and **ElevenLabs** (`ELEVEN_API_KEY`, `ELEVENLABS_VOICE_ID`) for Voice Mode
  - **LangSmith** (`LANGSMITH_API_KEY`) for tracing and evaluations

---

## Local Setup

### 1. Install dependencies and start databases

```bash
git clone https://github.com/extrawest/langgraph-voice-chat.git
cd langgraph-voice-chat
npm ci
docker compose up -d postgres qdrant
```

### 2. Configure environment variables

Use the root [`.env.example`](.env.example) as a reference and create `.env` files in each workspace from their respective examples:

- `apps/api/.env` (from `apps/api/.env.example`)
- `apps/voice/.env` (from `apps/voice/.env.example`)
- `apps/web/.env` (from `apps/web/.env.example`, optional if API runs on `http://localhost:5000/api`)

Start with these commands on macOS or Linux. Keep existing environment files if you already have them.

```bash
cp -n apps/api/.env.example apps/api/.env
cp -n apps/voice/.env.example apps/voice/.env
openssl rand -hex 32
```

Paste the generated random value into `JWT_ACCESS_SECRET` in the API environment. Configure `GEMINI_API_KEY` for text and embeddings. Add both MCP keys to enable both tools. Leave secrets out of the web workspace. Only variables intended for browser users belong in `VITE_*`.

For Qdrant Cloud Free Tier, start only PostgreSQL locally. Set `QDRANT_URL` to the cluster HTTPS endpoint and `QDRANT_API_KEY` to a key with collection and index creation permissions. Use fresh collection names for a new environment. The API initializes the chat collection on first use. Mem0 maintains its own collections. Changing the endpoint does not migrate existing data.

### 3. Push the database schema

```bash
npm run db:plan -w apps/api
npm run db:push -w apps/api
```

### 4. Run the API and Web UI

In separate terminals:

```bash
npm run dev -w apps/api
```

```bash
npm run dev -w apps/web
```

Open the Vite URL (typically `http://localhost:5173`). Register and sign in. The browser uses session storage to keep the login across reloads. Sign out to clear it. The sidebar loads 50 chats at a time.

Try “Remember that my favorite hobby is birdwatching.” Start a new chat and ask “What hobby did I mention?” For web tools, try “Use Tavily to find two birdwatching spots in Lisbon with sources” and “Use Firecrawl to summarize https://example.com”.

![A saved preference recalled in another chat](docs/memory.png)

### 5. Run the LiveKit Voice Worker

Create a [LiveKit project](https://livekit.io/) and set the same URL, API key, API secret and agent name in both the API and worker environments. Put the ElevenLabs key and voice ID only in the worker environment. Set `CHAT_API_URL` to the API origin without `/api`. Restart the API after changing credentials.

Download the Silero VAD model files once, then start the worker:

```bash
npm run download-files -w apps/voice
npm run dev -w apps/voice
```

Open a conversation, click **Voice**, grant microphone access and ask a question. Check both captions, listen for the response, end the session and reload the chat. Use HTTPS outside localhost.

Install the [LiveKit CLI](https://docs.livekit.io/reference/developer-tools/livekit-cli/agent/) for its local console broker. On macOS, run `brew install livekit-cli`. To test the voice agent directly in your terminal/console, set `VOICE_CONSOLE_CHAT_ID` and `VOICE_CONSOLE_ACCESS_TOKEN` in `apps/voice/.env` and run:

```bash
npm run console -w apps/voice
```

Use a dedicated test account. The sign-in endpoint returns `access_token` and the chat URL ends with the chat ID. Keep these values private. The console token expires after 24 hours. Sign in again to get a new one. Console turns use the normal authenticated route and are saved as voice messages. Browser voice sessions use a separate short-lived token scoped to the selected chat.

### 6. Run LangSmith Evaluation

Set `LANGSMITH_TRACING=true`, `LANGSMITH_PROJECT` and `LANGSMITH_API_KEY` in the API environment. Create an empty dataset in LangSmith and set `LANGSMITH_EVAL_DATASET` to its name. Run `npm run eval:seed -w apps/api` once to add three synthetic cases. It refuses to modify a populated dataset.

Each example needs a string input named `question`. Optional reference outputs are `answerContains` and `tool`. Omit `tool` if no tool should run. The evaluation checks answer content, successful tool selection and absence of tool errors. It exits with a failure if any check fails.

```bash
npm run eval:chat -w apps/api
```

---

## Verification

| Command | Coverage |
| --- | --- |
| `npm run check` | Type checks, web build, lint, API and LiveKit adapter tests |
| `npm run test:integration` | Disposable PostgreSQL and Qdrant containers, authentication, tenant isolation, vector search, retry recovery and history pagination |
| `npm run test:live` | Integration suite plus Gemini, Mem0 recall, streaming, Tavily and Firecrawl using configured credentials |
| `npm run eval:chat -w apps/api` | LangSmith experiment on the configured dataset |

Integration tests require Bash, Docker, OpenSSL and curl. The live suite sends synthetic prompts to providers and uses their quotas. It spaces tool requests to reduce rate limiting. Adapter tests use simulated transcripts. An acoustic voice test still requires a microphone, LiveKit and ElevenLabs.

## Deployment

Use Node.js 24 or later, a managed PostgreSQL database, Qdrant Cloud and a host that supports long-running processes. Configure environment variables through the host's secret manager. Keep the API and worker on separate processes.

1. Install with `npm ci`. Build with `VITE_API_BASE_URL=/api npm run build`. Run the database plan and review it before applying schema changes.
2. Set `SERVE_WEB=true`, `WEB_ORIGIN` to the public HTTPS origin and `PORT` to the assigned port. Run `npm start`. Express serves the built web client and API on the same origin. Use `/healthz` for the process health check.
3. Forward SSE without buffering and allow at least 120 seconds per response. Use one API instance because turn locks and the retry scheduler are process-local.
4. On the worker, download the voice models at build time and run `npm start -w apps/voice`. Use the API origin for `CHAT_API_URL`. The worker needs outbound access to LiveKit, ElevenLabs and the API.
5. Verify sign-in, chat reload, streaming, voice and cross-chat recall on the public URL before sharing it.

## Troubleshooting

- **Memory or embeddings pending.** The API stores pending work on the Qdrant message. It scans every minute, starting two minutes after the turn, with up to six retries and exponential backoff. Check provider quotas and server logs. Memory extraction is selective and may omit details.
- **Missing tool results.** Check the API keys, outbound HTTPS and provider quotas. Failed tool calls produce a warning and do not count as successful executions.
- **Voice unavailable.** Check that the API and worker use the same LiveKit project and agent name. If port 5000 is in use, set `PORT=5050` in the API environment, `VITE_API_BASE_URL=http://localhost:5050/api` in the web environment and `CHAT_API_URL=http://localhost:5050` in the worker environment. Confirm that the worker is connected and that the selected ElevenLabs voice is available to your account.
- **Chats fail to load.** Verify PostgreSQL connectivity, the Qdrant endpoint, and the named 768-dimensional cosine vector `embedding`. Use a separate collection instead of overwriting incompatible data.

## License

Copyright 2026 Extrawest. Licensed under the [Apache License 2.0](LICENSE).

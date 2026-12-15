# LangGraph Voice Chat web

This React app uses the Express API for sign-in, saved chats, and streamed replies. Voice mode connects to LiveKit from an open chat.

## Run locally

Use Node.js 24 or newer. Run these commands from the monorepo root.

```bash
npm install
docker compose up -d postgres qdrant
```

Set `DATABASE_URL` and `JWT_ACCESS_SECRET` in `apps/api/.env` using the [API environment example](../api/.env.example). Add a Gemini key for AI replies. Tavily and Firecrawl keys enable web search and page reading.

```bash
npm run db:plan -w apps/api
npm run db:push -w apps/api
npm run dev -w apps/api
```

In another terminal, run the frontend.

```bash
npm run dev -w apps/web
```

Open the URL printed by Vite. The browser defaults to `http://localhost:5000/api`. If you use a different API URL, copy [the frontend environment example](.env.example) to `apps/web/.env` and set `VITE_API_BASE_URL`. Match `WEB_ORIGIN` in the API environment to the browser's origin.

The browser keeps the JWT in session storage so the chat survives a refresh in the same tab. Sign out to clear the session.

## Voice

Set the LiveKit connection variables in both the API and [worker environment](../voice/.env.example). Configure the ElevenLabs key and voice ID in the worker environment, then run:

```bash
npm run download-files -w apps/voice
npm run start -w apps/voice
```

Open an existing chat or select **New voice chat** on the start page. Select **Voice** and grant microphone access. Serve the frontend over HTTPS when using a deployed URL. The app shows live captions, then reloads the saved messages when a turn completes. [LiveKit browser quickstart](https://docs.livekit.io/frontends/start/react-quickstart/)

## Project map

- [Auth page](src/pages/auth/Auth.tsx) sends credentials to Express and stores the returned token.
- [Browser API client](src/lib/chat-api.ts) adds the Bearer header and reads streamed reply events.
- [Chat layout](src/layouts/Chat.layout.tsx) guards the chat routes and loads the sidebar.
- [Chat page](src/pages/chat/Chat.tsx) shows saved messages and appends reply chunks as they arrive.
- [Voice controls](src/components/chat/ChatVoice.tsx) manage the LiveKit connection, microphone, and playback.

```bash
npm run lint -w apps/web
npm run build -w apps/web
```

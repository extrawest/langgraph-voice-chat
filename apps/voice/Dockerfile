# Build with the repository root as context.
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/voice/package.json apps/voice/
RUN npm ci --workspace=apps/voice --omit=dev --no-audit --no-fund
COPY apps/voice/src apps/voice/src
USER node
WORKDIR /app/apps/voice
RUN node src/main.ts download-files
ENV NODE_ENV=production
CMD ["node", "src/main.ts", "start"]

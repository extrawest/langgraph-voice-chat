#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
pg=""
qd=""
cleanup() {
  if [[ -n "$pg" ]]; then docker stop -t 2 "$pg" >/dev/null; fi
  if [[ -n "$qd" ]]; then docker stop -t 2 "$qd" >/dev/null; fi
}
trap cleanup EXIT
export JWT_ACCESS_SECRET="$(openssl rand -hex 32)"
password="$(openssl rand -hex 20)"
pg=$(docker run --rm -d -p 127.0.0.1::5432 -e POSTGRES_PASSWORD="$password" postgres:alpine)
qd=$(docker run --rm -d -p 127.0.0.1::6333 qdrant/qdrant:latest)
export DATABASE_URL="postgresql://postgres:$password@$(docker port "$pg" 5432)/postgres"
export QDRANT_URL="http://$(docker port "$qd" 6333)"
export QDRANT_API_KEY="" QDRANT_COLLECTION=chats MEM0_COLLECTION=user_memories MEM0_TELEMETRY=false
export LANGSMITH_TRACING=false LANGCHAIN_TRACING_V2=false
for i in {1..45}; do
  if docker exec "$pg" pg_isready -h 127.0.0.1 -U postgres >/dev/null && curl -fsS "$QDRANT_URL/readyz" >/dev/null; then break; fi
  sleep 1
done
npm run db:push -w apps/api
cd apps/api
node --env-file-if-exists=.env --test test/integration.mjs

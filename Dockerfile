FROM node:24-bookworm-slim AS frontend
WORKDIR /src
COPY client/package.json client/package-lock.json ./
COPY client/vendor/ ./vendor/
RUN --mount=type=cache,target=/root/.npm npm ci
COPY CHANGELOG.md /CHANGELOG.md
COPY scripts/changelog.mjs /scripts/changelog.mjs
COPY client/ ./
ARG VITE_SENTRY_DSN=""
ARG BUGSINK_AUTH_TOKEN=""
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN
RUN npm run build

FROM golang:1.27.1-bookworm AS backend
WORKDIR /src
COPY server/go.mod server/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod \
    go mod download
COPY server/*.go ./
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -o /tanaka .

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=backend /tanaka /app/tanaka
COPY --from=frontend /src/dist /app/public
COPY --chmod=755 deploy/start.sh /app/start.sh
ENV PORT=8080 TANAKA_WEB_ROOT=/app/public APP_ENV=production SESSION_SECURE_COOKIE=true
USER 65532:65532
EXPOSE 8080
CMD ["/app/start.sh"]

# syntax=docker/dockerfile:1

# ---------- Stage 1: build the React app ----------
FROM node:24-alpine AS build
WORKDIR /app

# Install dependencies first so this layer is cached until package files change.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# VITE_* values are built into the browser bundle: never pass secrets here.
ARG VITE_API_URL=/api
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build


# ---------- Stage 2: serve with nginx (non-root image, listens on 8080) ----------
FROM nginxinc/nginx-unprivileged:1.27-alpine

# Where nginx forwards /api requests. Default matches a Docker Compose service named "backend".
ENV BACKEND_URL=http://backend:8000

# The nginx image fills ${BACKEND_URL} into templates at startup.
COPY nginx.conf /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/ > /dev/null || exit 1

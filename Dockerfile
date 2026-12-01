FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 DB_PATH=/var/lib/lidhja/lidhja.sqlite
RUN install -d -m 0700 -o node -g node /var/lib/lidhja
COPY --chown=node:node package.json server.mjs core.mjs imports.mjs operations.mjs templates.mjs ai.mjs worker.mjs schema.sql ./
COPY --chown=node:node public ./public
USER node
EXPOSE 3000
CMD ["node","server.mjs"]

FROM node:26-alpine

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY --chown=node:node app.js authRepository.js server.js taskRepository.js schema.sql ./
COPY --chown=node:node public ./public

USER node
EXPOSE 3000

CMD ["node", "server.js"]

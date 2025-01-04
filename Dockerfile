FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run typecheck && npm test && npm run build
ENV NODE_ENV=production PORT=4037
USER node
EXPOSE 4037
CMD ["npm","start"]

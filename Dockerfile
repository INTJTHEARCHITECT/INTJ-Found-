FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY tsconfig.json ./
COPY src/ ./src/
COPY config/ ./config/

RUN npm run build

EXPOSE 3000

CMD ["node", "dist/index.js"]

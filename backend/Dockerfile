FROM node:22-alpine AS development
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
EXPOSE 5001
CMD ["npm", "start"]

FROM development AS production
RUN npm prune --omit=dev
ENV NODE_ENV=production
USER node

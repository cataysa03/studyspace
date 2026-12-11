FROM node:22-alpine
WORKDIR /usr/src/app
ENV NODE_ENV=production
# Dependencies first (cached layer), installed exactly from the lockfile
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
USER node
EXPOSE 3000
CMD ["node", "server.js"]

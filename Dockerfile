# OSM-BDC - Base de connaissance de la suite OSM
FROM node:22-alpine

WORKDIR /app

# Le fichier de verrouillage est copie avec le manifeste : npm ci garantit des
# versions identiques d'un build a l'autre (jsdom, en devDependencies, est exclu).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server.js ./
COPY lib ./lib
COPY public ./public

# Convention de la suite (OSM-GRC) : le conteneur ecoute sur 3000,
# la publication se fait sur le port de l'outil (3005:3000 dans docker-compose.yml).
ENV PORT=3000
ENV OSM_DATA_DIR=/data

# /data est monte depuis l'hote (voir docker-compose.yml) : les droits du dossier
# hote priment, d'ou le chown 1000:1000 a faire cote hote avant le premier lancement.
RUN mkdir -p /data && chown -R node:node /data /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/login.html || exit 1

CMD ["node", "server.js"]

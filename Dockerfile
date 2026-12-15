# Imagen oficial de Playwright: trae Chromium y todas sus dependencias del sistema.
# La versión debe coincidir con la del paquete "playwright" de package.json.
FROM mcr.microsoft.com/playwright:v1.63.0-noble AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM mcr.microsoft.com/playwright:v1.63.0-noble
ENV NODE_ENV=production \
    PORT=3000 \
    RAMPA_DATA_DIR=/data
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/server/demo-site ./server/demo-site
COPY --from=build /app/server/index-sets ./server/index-sets
RUN mkdir -p /data && chown pwuser:pwuser /data
# Usuario sin privilegios que ya trae la imagen de Playwright.
# Sin instrucción VOLUME (Railway la rechaza): monta el volumen al correr, p. ej. docker run -v rampa-data:/data.
USER pwuser
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server/src/index.js"]

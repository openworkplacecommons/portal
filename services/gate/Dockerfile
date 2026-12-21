# Admin gate for the OWC dev site. Node runs the TypeScript sources directly
# (type stripping), so there is no build step and no npm dependency.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
RUN mkdir -p /data && chown node:node /data
USER node
ENV NODE_ENV=production GATE_PORT=8081 GATE_DATA_DIR=/data
EXPOSE 8081
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8081/_gate/health >/dev/null || exit 1
CMD ["node", "src/server.ts"]

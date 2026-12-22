FROM node:24-alpine

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    PUID=1000 \
    PGID=1000

WORKDIR /app

# 项目零依赖，不需要 npm install
COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node web ./web
COPY --chown=node:node docker-entrypoint.js ./docker-entrypoint.js

# 数据目录（SQLite、上传文件、favicon 缓存）由运行时 VOLUME / compose 挂载创建，
# 不在此处执行 RUN：避免构建阶段为临时容器创建网络，受限 Docker 环境也能构建。

EXPOSE 3000
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/auth/config').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# 以 root 启动，由 entrypoint 自动调整权限后降权运行
CMD ["node", "docker-entrypoint.js"]

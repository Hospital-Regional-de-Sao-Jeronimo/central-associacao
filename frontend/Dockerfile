FROM node:22-alpine

WORKDIR /app

RUN corepack enable
RUN corepack prepare pnpm@10.17.1 --activate

COPY package.json pnpm-lock.yaml ./

RUN pnpm install --frozen-lockfile \
  && rm -rf /root/.local/share/pnpm/store /root/.cache

COPY . .

EXPOSE 5173

CMD ["pnpm", "dev", "--host"]
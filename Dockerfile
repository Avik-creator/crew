# The Crew server, for hosts like Railway. Installs only the server and the
# workspace packages it uses (no Electron), and runs the TypeScript directly.
FROM node:24-slim

ENV NODE_ENV=production \
    # Leaves headroom under a 512 MB container
    NODE_OPTIONS=--max-old-space-size=384

WORKDIR /app
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/server/package.json apps/server/
COPY packages/agent/package.json packages/agent/
COPY packages/computer/package.json packages/computer/
COPY packages/db/package.json packages/db/
COPY packages/mcp/package.json packages/mcp/
COPY packages/shared/package.json packages/shared/
# tsx lives in the root's devDependencies, so the root is installed too
RUN pnpm install --frozen-lockfile --prod=false --filter "@crew/server..." --filter "crew"

COPY apps/server apps/server
COPY packages packages

WORKDIR /app/apps/server
EXPOSE 8787
CMD ["node", "--import", "tsx", "src/index.ts"]

FROM node:22-bookworm

ENV DEBIAN_FRONTEND=noninteractive \
    PLAYWRIGHT_BROWSERS_PATH=/opt/playwright \
    NPM_CONFIG_CACHE=/tmp/npm \
    HOME=/tmp

WORKDIR /var/task
COPY package.json package-lock.json ./
RUN npm ci \
    && npx playwright install --with-deps chromium \
    && apt-get clean
COPY tsconfig.json tsconfig.signup.json ./
COPY pages/IbmVerifyLoginPage.ts pages/IbmVerifySignupPage.ts ./pages/
COPY spike/*.ts ./spike/
RUN npm run build:signup

ENTRYPOINT ["node"]
CMD [".signup-build/spike/ecs-worker-cli.js"]

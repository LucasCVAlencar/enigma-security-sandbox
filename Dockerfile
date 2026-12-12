# Base image with Node.js 20, the minimum version specified in package.json.
FROM node:20-bookworm-slim

# All application files are placed in this directory inside the container.
WORKDIR /app

# Copy only the manifests first to take advantage of Docker's build cache.
COPY package.json package-lock.json ./

# Install only the dependencies required to run the application.
RUN npm ci --omit=dev \
    && mkdir -p /app/private-uploads \
    && chown -R node:node /app

# Static frontend, backend, and application scripts.
COPY --chown=node:node public ./public
COPY --chown=node:node src ./src
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node sql ./sql

# The application listens on port 3000.
# EXPOSE documents the port; it does not publish anything to the internet by itself.
EXPOSE 3000

# Run as a non-root user.
USER node

# Environment variables are provided by Docker Compose or the docker run command.
CMD ["npm", "start"]

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Sign-in settings are baked into the build (they are public IDs, not secrets); docker-compose passes them from .env
ARG VITE_AUTH_MODE
ENV VITE_AUTH_MODE=$VITE_AUTH_MODE
ARG VITE_MSAL_CLIENT_ID
ENV VITE_MSAL_CLIENT_ID=$VITE_MSAL_CLIENT_ID
ARG VITE_MSAL_AUTHORITY
ENV VITE_MSAL_AUTHORITY=$VITE_MSAL_AUTHORITY
ARG VITE_MSAL_KNOW_AUTHORITIES
ENV VITE_MSAL_KNOW_AUTHORITIES=$VITE_MSAL_KNOW_AUTHORITIES
ARG VITE_MSAL_REDIRECT_URI
ENV VITE_MSAL_REDIRECT_URI=$VITE_MSAL_REDIRECT_URI
ARG VITE_MSAL_AZURE_AD_B2C_APP_SCOPE_URI
ENV VITE_MSAL_AZURE_AD_B2C_APP_SCOPE_URI=$VITE_MSAL_AZURE_AD_B2C_APP_SCOPE_URI
RUN npm run build

FROM nginx:1.29-alpine
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
# only ADI_API_URL is filled in, so nginx variables like $uri stay as they are
ENV ADI_API_URL=http://host.docker.internal:8000 NGINX_ENVSUBST_FILTER=^ADI_API_URL$
COPY --from=build /app/dist /usr/share/nginx/html

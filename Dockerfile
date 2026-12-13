# Static site: nginx serves dist/. The build step only bakes the CV text into the pages (scripts/build.mjs);
# three.js still loads from a CDN.
FROM node:24-alpine AS build
WORKDIR /app
COPY site/ site/
COPY scripts/ scripts/
RUN node scripts/build.mjs

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/
EXPOSE 80

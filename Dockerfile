# Static site served by nginx as a non-root user (listens on 8080).
FROM nginxinc/nginx-unprivileged:1.30.6-alpine

COPY nginx/default.conf /etc/nginx/conf.d/default.conf
COPY nginx/security-headers.conf /etc/nginx/security-headers.conf
COPY site/ /usr/share/nginx/html/

EXPOSE 8080

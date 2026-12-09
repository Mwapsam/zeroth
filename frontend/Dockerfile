FROM nginx:1.27-alpine

# openssl generates the temporary self-signed certificate on first start.
RUN apk add --no-cache openssl \
    && rm -f /etc/nginx/conf.d/default.conf

COPY nginx.conf /etc/nginx/zbs/default.conf.template
COPY docker-entrypoint.d/10-ssl-bootstrap.sh /docker-entrypoint.d/10-ssl-bootstrap.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/10-ssl-bootstrap.sh \
    && chmod +x /docker-entrypoint.d/10-ssl-bootstrap.sh

# Only the public site. Never copy credentials/ or other local folders.
COPY index.html admin.html /usr/share/nginx/html/
COPY css /usr/share/nginx/html/css
COPY js /usr/share/nginx/html/js
COPY images /usr/share/nginx/html/images

EXPOSE 80 443

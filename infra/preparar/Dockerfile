FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gettext-base jq osmium-tool unzip && rm -rf /var/lib/apt/lists/*
COPY preparar.sh /preparar.sh
ENTRYPOINT ["/bin/bash", "/preparar.sh"]

FROM eclipse-temurin:21-jre
RUN apt-get update && apt-get install -y --no-install-recommends zstd && rm -rf /var/lib/apt/lists/*
# Publicado por komoot; la suma es la que figura en su página de versiones.
ADD --chmod=644 --checksum=sha256:a89707c0045e4807b2a1180e132e68e108d998709f48b6c94b98a6e281f571a5 https://github.com/komoot/photon/releases/download/1.3.0/photon-1.3.0.jar /photon.jar
WORKDIR /srv
EXPOSE 2322
ENTRYPOINT ["java", "-jar", "/photon.jar"]

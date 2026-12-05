# The Linux release build environment: Ubuntu 22.04 keeps the .deb and AppImage compatible with the oldest supported
# glibc, as the GitHub runner did. Built once on the build machine by scripts/release-local.mjs and reused.
FROM ubuntu:22.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git build-essential file patchelf xz-utils \
      libwebkit2gtk-4.1-dev libsoup-3.0-dev libjavascriptcoregtk-4.1-dev libayatana-appindicator3-dev \
      librsvg2-dev libxdo-dev libssl-dev \
 && rm -rf /var/lib/apt/lists/*

ARG NODE_VERSION=22.21.1
RUN curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
      | tar -xJ -C /usr/local --strip-components=1

ENV RUSTUP_HOME=/opt/rustup CARGO_HOME=/opt/cargo PATH=/opt/cargo/bin:$PATH
RUN curl -fsSL https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable --no-modify-path

# linuxdeploy (the AppImage) runs without FUSE
ENV APPIMAGE_EXTRACT_AND_RUN=1 CARGO_TERM_COLOR=always
WORKDIR /src

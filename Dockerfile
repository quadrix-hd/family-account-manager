# syntax=docker/dockerfile:1
# =====================================================================
#  Family Account Manager v2 – production image
#  node (SPA build) → go (static binary with the SPA embedded) → distroless
# =====================================================================
# Base images: Dependabot (docker) keeps them current. For reproducible builds pin them by digest,
# e.g. golang:1.26-alpine@sha256:… – Dependabot then updates the digests too.
ARG NODE_VERSION=22-alpine
# Go toolchain: must be a release that still receives security fixes (the two newest minor
# versions) – the standard library (net/http, crypto/*) is compiled into the binary.
ARG GO_VERSION=1.26-alpine

# ---------- 1. Web UI (platform independent, built once on the build host) ----------
FROM --platform=$BUILDPLATFORM node:${NODE_VERSION} AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
# --ignore-scripts: no install hooks of (transitive) npm packages run during the build
RUN npm ci --no-audit --no-fund --ignore-scripts
COPY web/ ./
RUN npm run build

# ---------- 2. Go binary (cross-compiled, no QEMU needed) ----------
FROM --platform=$BUILDPLATFORM golang:${GO_VERSION} AS build
ARG TARGETOS
ARG TARGETARCH
ARG VERSION=dev
WORKDIR /src
# Standard library only – go.sum is optional
COPY go.mod go.su[m] ./
COPY cmd/ ./cmd/
COPY internal/ ./internal/
# The SPA is embedded with go:embed from internal/web/dist
COPY --from=web /src/web/dist ./internal/web/dist
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -ldflags "-s -w -X main.version=${VERSION}" -o /out/fam ./cmd/fam \
 && mkdir -p /out/data

# ---------- 3. Runtime: distroless static (CA certs + tzdata, no shell, uid 65532) ----------
FROM gcr.io/distroless/static-debian12:nonroot
ARG VERSION=dev
LABEL org.opencontainers.image.title="Family Account Manager" \
      org.opencontainers.image.description="Self-hosted dashboard for family accounts with an end-to-end encrypted vault – one Go binary, encrypted at rest" \
      org.opencontainers.image.source="https://github.com/quadrix-hd/family-account-manager" \
      org.opencontainers.image.url="https://github.com/quadrix-hd/family-account-manager" \
      org.opencontainers.image.documentation="https://github.com/quadrix-hd/family-account-manager#readme" \
      org.opencontainers.image.version="${VERSION}"
COPY --from=build /out/fam /fam
# Empty data directory owned by the nonroot user. Used as-is for named volumes;
# for bind mounts (./data) the host directory must be owned by 65532:65532 (install.sh does this).
COPY --from=build --chown=65532:65532 /out/data /data
ENV FAM_DATA_DIR=/data \
    FAM_LISTEN=:3000 \
    TZ=Europe/Berlin
USER nonroot:nonroot
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["/fam", "healthcheck"]
ENTRYPOINT ["/fam"]
CMD ["serve"]

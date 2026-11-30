# syntax=docker/dockerfile:1

FROM rust:1-bookworm AS dependencies
WORKDIR /app

# Keep compiled crates and the locked registry sources in an exportable layer.
COPY Cargo.toml Cargo.lock ./
RUN mkdir -p src \
    && echo "fn main() {}" > src/main.rs \
    && cargo build --release --locked \
    && cargo clean --release --locked -p starward-backend \
    && rm -rf src

FROM dependencies AS builder
COPY build.rs ./build.rs
COPY src ./src
ARG APP_VERSION=0.0.0-dev
RUN touch build.rs src/main.rs \
    && cargo build --release --locked

FROM debian:bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --create-home starward

WORKDIR /app
COPY --link --from=builder /app/target/release/starward-backend /usr/local/bin/starward-backend

ARG APP_VERSION=0.0.0-dev

ENV HOST=0.0.0.0
ENV PORT=8080
ENV RUST_LOG=starward_backend=info,tower_http=info
ENV APP_VERSION=${APP_VERSION}

LABEL org.opencontainers.image.title="Starward Backend" \
      org.opencontainers.image.description="Starward Password Manager - Rust Axum encrypted vault backend" \
      org.opencontainers.image.version="${APP_VERSION}"

USER starward
EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
    CMD curl -fsS http://127.0.0.1:8080/api/health || exit 1

CMD ["/usr/local/bin/starward-backend"]

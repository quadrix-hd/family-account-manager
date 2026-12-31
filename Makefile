# Family Account Manager v2 – developer shortcuts
#   make web     build the SPA (web/dist) and copy it to internal/web/dist for go:embed
#   make build   build the binary ./fam (includes `web`)
#   make test    go test -race + web typecheck
#   make lint    gofmt, go vet, eslint, shellcheck
#   make run     run the server locally with ./data (dev key generated on first run)
#   make docker  build the container image family-account-manager:local

VERSION ?= $(shell cat VERSION 2>/dev/null || echo dev)
IMAGE   ?= family-account-manager:local
GOFLAGS_BUILD = -trimpath -ldflags "-s -w -X main.version=$(VERSION)"

.PHONY: all web build test lint run docker clean

all: build

web/node_modules: web/package-lock.json
	cd web && npm ci --no-audit --no-fund --ignore-scripts
	@touch web/node_modules

web: web/node_modules
	cd web && npm run build
	find internal/web/dist -mindepth 1 ! -name .gitkeep -delete
	cp -r web/dist/. internal/web/dist/

build: web
	CGO_ENABLED=0 go build $(GOFLAGS_BUILD) -o fam ./cmd/fam

test:
	go test -race ./...
	cd web && npm run typecheck

lint:
	@out="$$(gofmt -l cmd internal)"; if [ -n "$$out" ]; then echo "gofmt needed:"; echo "$$out"; exit 1; fi
	go vet ./...
	cd web && npm run lint
	shellcheck -s sh install.sh

run: build
	mkdir -p data
	FAM_DATA_DIR=./data FAM_LISTEN=127.0.0.1:3000 FAM_TRUST_PROXY_HOPS=0 FAM_LOG_LEVEL=debug ./fam serve

docker:
	docker build --build-arg VERSION=$(VERSION) -t $(IMAGE) .

clean:
	rm -rf fam web/dist
	find internal/web/dist -mindepth 1 ! -name .gitkeep -delete

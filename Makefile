-include .env
export

RUN_DIR := _running
PID_DIR := $(RUN_DIR)/pids
LOG_DIR := $(RUN_DIR)/logs
PID_FILE := $(PID_DIR)/pyn-web.pid
LOG_FILE := $(LOG_DIR)/pyn-web.log

.PHONY: install help build build-lib smoke-package pack run start stop restart status test fmt fmt-check lint boundary-check docs-check dev-image-test check clean release-checks release release-skip-tests release-publish release-test

install:
	npm install

help:
	@echo "pyn-web — local dev commands"
	@echo ""
	@echo "  make build         build the project"
	@echo "  make build-lib     build the npm package into lib/ (library build and type declarations)"
	@echo "  make smoke-package build lib/, pack it and build a composing app against the tarball"
	@echo "  make pack          build lib/ and produce the publishable tarball without publishing"
	@echo "  make run           run in the foreground"
	@echo "  make start         run in the background (pid/log under $(RUN_DIR)/)"
	@echo "  make stop          stop what 'make start' started"
	@echo "  make restart       stop, then start"
	@echo "  make status        report whether the background process is running"
	@echo "  make test          run the test suite"
	@echo "  make fmt           auto-format"
	@echo "  make fmt-check     format check, no writes"
	@echo "  make lint          linter, type check and public-boundary check"
	@echo "  make boundary-check  fail on private references or secrets in tracked files"
	@echo "  make check         fmt-check + lint + test — what CI runs"
	@echo "  make dev-image-test self-test of the dev image naming and removal rules"
	@echo "  make release VER=x.y.z TITLE=...  run release checks, bump version, open the release PR (docs/releasing.md)"
	@echo "  make release HOTFIX=1  the same for a repair of the current release (vX.Y.Z-hotfix)"
	@echo "  make release-publish  tag the merged release commit; the tag publishes the image, package and release"
	@echo "  make clean         remove build artifacts and PID/log files"

build:
	npm run build

build-lib:
	npm run build:lib

smoke-package: build-lib
	bash scripts/smoke-package.sh

pack: build-lib
	npm pack

run:
	npm run dev

# PID-file background run; only `run` is per-stack.
start:
	@mkdir -p $(PID_DIR) $(LOG_DIR)
	@if [ -f $(PID_FILE) ] && kill -0 "$$(cat $(PID_FILE))" 2>/dev/null; then \
		echo "already running (pid $$(cat $(PID_FILE)))"; \
	else \
		( $(MAKE) run > $(LOG_FILE) 2>&1 & echo $$! > $(PID_FILE) ); \
		sleep 1; \
		echo "started (pid $$(cat $(PID_FILE))), logs: $(LOG_FILE)"; \
	fi

stop:
	@if [ -f $(PID_FILE) ] && kill -0 "$$(cat $(PID_FILE))" 2>/dev/null; then \
		kill "$$(cat $(PID_FILE))"; \
		rm -f $(PID_FILE); \
		echo "stopped"; \
	else \
		echo "not running"; \
		rm -f $(PID_FILE); \
	fi

restart: stop start

status:
	@if [ -f $(PID_FILE) ] && kill -0 "$$(cat $(PID_FILE))" 2>/dev/null; then \
		echo "running (pid $$(cat $(PID_FILE)))"; \
	else \
		echo "not running"; \
	fi

test:
	npm test

fmt:
	npm run format

fmt-check:
	npm run format:check

lint:
	npm run lint && npm run typecheck
	python3 scripts/check_public_boundary.py

boundary-check:
	python3 scripts/check_public_boundary.py

docs-check:
	python3 scripts/check_docs.py

dev-image-test:
	python3 -I scripts/test_dev_image.py

check: fmt-check lint test

clean:
	rm -rf dist lib *.tgz
	rm -rf $(RUN_DIR)

release-checks:
	bash scripts/release-checks.sh

# Branch, bump, open the release PR; after the squash merge, release-publish tags the merged commit (docs/releasing.md).
# Usage: make release [VER=x.y.z] [TITLE="Some title"] [HOTFIX=1] [SKIP_CHECKS=1] [FORCE_CHECKS=1] [YES=1]
release:
	@bash scripts/release.sh release

release-skip-tests: export SKIP_CHECKS=1
release-skip-tests: release

# Tags the merged release commit; the tag runs the release workflow (image, npm package, GitHub Release).
release-publish:
	@bash scripts/release.sh publish

release-test:
	bash tests/release-scripts.test.sh

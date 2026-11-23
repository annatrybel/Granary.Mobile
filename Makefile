NODE ?= node
NPM ?= npm
DOCKER_BIN ?= docker
API_DIR ?= ../Granary.Api
DOCKER_WAIT_TIMEOUT ?= 60
DOCKER_POLL_INTERVAL ?= 1

ENSURE_DOCKER = if ! command -v "$(DOCKER_BIN)" >/dev/null 2>&1; then \
		echo ""; \
		echo "======================================================================"; \
		echo " ERROR: Docker is not installed!"; \
		echo "----------------------------------------------------------------------"; \
		echo " Docker is required when running the full stack (the Granary.Api"; \
		echo " backend uses Docker for PostgreSQL 17 and integration tests)."; \
		echo " Please install Docker Desktop (macOS / Windows / Linux) or Docker"; \
		echo " Engine (Linux) and try again:"; \
		echo "   https://docs.docker.com/get-docker/"; \
		echo "======================================================================"; \
		echo ""; \
		exit 1; \
	fi; \
	if ! "$(DOCKER_BIN)" info >/dev/null 2>&1; then \
		os_name="$${DOCKER_OS:-$$(uname -s 2>/dev/null || echo Unknown)}"; \
		echo "Docker is not running. Attempting to start Docker service ($$os_name)..."; \
		case "$$os_name" in \
			Darwin*) \
				if command -v open >/dev/null 2>&1 && open -a Docker >/dev/null 2>&1; then \
					true; \
				else \
					echo "Could not start Docker automatically on macOS. Please launch Docker Desktop manually and try again."; \
					exit 1; \
				fi \
				;; \
			Linux*) \
				if command -v systemctl >/dev/null 2>&1 && (systemctl start docker >/dev/null 2>&1 || systemctl --user start docker-desktop >/dev/null 2>&1 || sudo systemctl start docker >/dev/null 2>&1); then \
					true; \
				elif command -v service >/dev/null 2>&1 && (service docker start >/dev/null 2>&1 || sudo service docker start >/dev/null 2>&1); then \
					true; \
				elif command -v powershell.exe >/dev/null 2>&1 && powershell.exe -NoProfile -NonInteractive -Command "Start-Process 'C:\Program Files\Docker\Docker\Docker Desktop.exe'" >/dev/null 2>&1; then \
					true; \
				else \
					echo "Could not start Docker service automatically on Linux. Please run 'sudo systemctl start docker' (or start Docker Desktop) and try again."; \
					exit 1; \
				fi \
				;; \
			MINGW*|MSYS*|CYGWIN*|Windows_NT*) \
				if [ -x "/c/Program Files/Docker/Docker/Docker Desktop.exe" ]; then \
					"/c/Program Files/Docker/Docker/Docker Desktop.exe" >/dev/null 2>&1 & \
				elif command -v powershell.exe >/dev/null 2>&1 && powershell.exe -NoProfile -NonInteractive -Command "if (Test-Path 'C:\Program Files\Docker\Docker\Docker Desktop.exe') { Start-Process 'C:\Program Files\Docker\Docker\Docker Desktop.exe' } else { Start-Service *docker* }" >/dev/null 2>&1; then \
					true; \
				elif command -v cmd.exe >/dev/null 2>&1 && cmd.exe /c "start \"\" \"C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe\"" >/dev/null 2>&1; then \
					true; \
				elif command -v net >/dev/null 2>&1 && (net start com.docker.service >/dev/null 2>&1 || net start docker >/dev/null 2>&1); then \
					true; \
				else \
					echo "Could not start Docker automatically on Windows. Please launch Docker Desktop manually and try again."; \
					exit 1; \
				fi \
				;; \
			*) \
				echo "Unsupported OS ($$os_name) for automatic Docker startup. Please start Docker manually and try again."; \
				exit 1 \
				;; \
		esac; \
		echo "Waiting for Docker engine to be ready..."; \
		elapsed=0; \
		while ! "$(DOCKER_BIN)" info >/dev/null 2>&1; do \
			if [ "$$elapsed" -ge "$(DOCKER_WAIT_TIMEOUT)" ]; then \
				echo "Timed out after $(DOCKER_WAIT_TIMEOUT)s waiting for Docker engine to become ready. Please ensure Docker is running and try again."; \
				exit 1; \
			fi; \
			sleep $(DOCKER_POLL_INTERVAL); \
			elapsed=$$((elapsed + 1)); \
		done; \
		echo "Docker is ready."; \
	fi;

ENSURE_NODE_MODULES = if [ ! -d "node_modules" ]; then \
		echo "node_modules not found. Installing dependencies..."; \
		$(NPM) install; \
	fi;

.PHONY: start-docker
start-docker: ## Ensure Docker is installed and start the Docker service if stopped
	@$(ENSURE_DOCKER)

.PHONY: install
install: ## Install workspace node_modules dependencies via npm
	$(NPM) install

# --- Development (uses fast native Node.js `node --run` script runner) ---
.PHONY: dev
dev: ## Start the user-app Angular dev server on http://localhost:4200
	@$(ENSURE_NODE_MODULES)
	$(NODE) --run start:user

.PHONY: dev-user
dev-user: dev ## Alias for `make dev` (start user-app on :4200)

.PHONY: dev-admin
dev-admin: ## Start the admin-app Angular dev server on http://localhost:4201
	@$(ENSURE_NODE_MODULES)
	$(NODE) --run start:admin

.PHONY: dev-both
dev-both: ## Start both user-app (:4200) and admin-app (:4201) Angular dev servers concurrently
	@$(ENSURE_NODE_MODULES)
	@$(NODE) --run build:shared
	@trap 'kill 0' INT TERM EXIT; \
	$(NODE) --run start:user & \
	$(NODE) --run start:admin & \
	wait

.PHONY: dev-all
dev-all: ## Start Granary.Api backend (:7290) and user-app (:4200) concurrently (auto-detects local vs remote DB)
	@$(ENSURE_NODE_MODULES)
	@echo "Starting full-stack Granary development environment (API + user-app)..."
	@trap 'kill 0' INT TERM EXIT; \
	$(MAKE) -C "$(API_DIR)" dev DB_URL="$(DB_URL)" & \
	$(NODE) --run start:user & \
	wait

.PHONY: dev-stack
dev-stack: ## Start Granary.Api backend (:7290) + user-app (:4200) + admin-app (:4201) (auto-detects local vs remote DB)
	@$(ENSURE_NODE_MODULES)
	@$(NODE) --run build:shared
	@echo "Starting full-stack Granary environment (API + user-app + admin-app)..."
	@trap 'kill 0' INT TERM EXIT; \
	$(MAKE) -C "$(API_DIR)" dev DB_URL="$(DB_URL)" & \
	$(NODE) --run start:user & \
	$(NODE) --run start:admin & \
	wait

# --- Build, Format, Translations & Verification ---
.PHONY: build
build: ## Build shared library, admin-app, and user-app for production
	@$(ENSURE_NODE_MODULES)
	$(NODE) --run build

.PHONY: build-shared
build-shared: ## Build the @granary/shared workspace library
	@$(ENSURE_NODE_MODULES)
	$(NODE) --run build:shared

.PHONY: build-user
build-user: ## Build shared + user-app (including runtime config.json) for production
	@$(ENSURE_NODE_MODULES)
	$(NODE) --run build:user

.PHONY: build-admin
build-admin: ## Build shared + admin-app for production
	@$(ENSURE_NODE_MODULES)
	$(NODE) --run build:admin

.PHONY: i18n-sync
i18n-sync: ## Sync static UI translation keys against the running API
	$(NODE) --run i18n:sync

.PHONY: format
format: ## Format TypeScript, HTML, CSS, and JSON files with Prettier
	@$(ENSURE_NODE_MODULES)
	$(NODE) --run format

.PHONY: format-check
format-check: ## Check Prettier formatting across projects without modifying files
	@$(ENSURE_NODE_MODULES)
	$(NODE) --run format:check

.PHONY: test
test: ## Run Angular unit test suites across shared, admin-app, and user-app
	@$(ENSURE_NODE_MODULES)
	$(NODE) --run test

.PHONY: verify
verify: ## Run the frontend verification gate (production build of shared, admin-app, and user-app)
	@$(ENSURE_NODE_MODULES)
	$(NODE) --run build

.PHONY: clean
clean: ## Remove dist/ and .angular/ build caches
	rm -rf dist .angular

# --- Help ---
.PHONY: help
help: ## Show available Granary.Mobile Makefile commands
	@echo "Granary.Mobile Makefile Commands:"
	@awk 'BEGIN {FS = ":.*?## "} /^[a-zA-Z0-9_-]+:.*?## / {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)

.DEFAULT_GOAL := help

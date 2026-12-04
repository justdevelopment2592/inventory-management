# Inventory Management (Gatehouse Microservice)

Standalone zero-trust **Inventory Management** repository separated into Clean Architecture **`backend/`** and **`frontend/`** folders, authenticating and routing all API traffic through the **Gatehouse API Gateway** (`http://localhost:9090`).

## Folder Structure

```text
inventory-management/
├── gatehouse-module.json      # Declarative route & feature manifest for Gatehouse IAM
├── register-module.sh         # Registers this microservice into Gatehouse IAM via GraphQL
├── backend/                   # Pure Java 17 Spring Boot API (:9093) — HMAC-SHA256 verified
└── frontend/                  # Separated Clean Architecture UI (:3001)
    ├── public/                # index.html + tokens.css (Minimal Atmospheric Glass)
    ├── src/
    │   ├── domain/            # inventoryRules.js (permissions, stock rules, pagination)
    │   ├── application/       # inventoryUseCases.js
    │   ├── infrastructure/    # gatewayClient.js, storageAdapter.js
    │   └── presentation/      # inventory.css, main.js
    └── server.mjs             # Standalone Node 22 server (port 3001)
```

## Run Locally

```bash
# 1. Build & start pure backend API (:9093)
cd backend && ./mvnw spring-boot:run

# 2. Register module into Gatehouse IAM (first time or on route changes)
./register-module.sh

# 3. Start standalone frontend (:3001)
node frontend/server.mjs
```

Open **http://localhost:3001** in your browser.

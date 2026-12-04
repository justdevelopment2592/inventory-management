# Gatehouse Inventory Microservice & Login Portal

Standalone zero-trust **Inventory** repository (`http://localhost:9093`) that delegates **all authentication and API traffic** through the **Gatehouse API Gateway** (`http://localhost:9090`).

## How It Connects to Gatehouse

1. **Login Page (`http://localhost:9093/`)**:
   - Sends `POST http://localhost:9090/auth/login`, `POST /auth/refresh`, `GET /auth/me`, and `POST /auth/logout` directly through the Gatehouse API Gateway.
2. **Inventory API (`/inventory/**`)**:
   - All frontend calls go to `http://localhost:9090/inventory/**` with `Authorization: Bearer <RS256 JWT>`.
   - Gatehouse Gateway calls `iam-service` (`/gateway/authorize`), checks Valkey-cached user/role permissions (`inventory.stock-list:view`, `inventory.stock-management:create|edit|delete`), strips client `x-user-*` headers, signs `HMAC-SHA256` `x-gateway-signature`, and proxies to `:9093`.
   - Direct calls to `http://localhost:9093/inventory` without a valid 30-second Gateway HMAC signature are rejected with `401 Untrusted Downstream Request`.

## Run Locally

```bash
chmod +x ./mvnw
./mvnw spring-boot:run
```
Then open **http://localhost:9093** in your browser.

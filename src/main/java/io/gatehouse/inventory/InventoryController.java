package io.gatehouse.inventory;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

@RestController
public class InventoryController {

    public record StockItem(
            String id,
            String sku,
            String name,
            String category,
            String warehouse,
            int stockQty,
            int reorderLevel,
            BigDecimal unitPriceUsd,
            String updatedBy,
            Instant updatedAt
    ) {}

    public record CreateStockRequest(
            String sku,
            String name,
            String category,
            String warehouse,
            Integer stockQty,
            Integer reorderLevel,
            BigDecimal unitPriceUsd
    ) {}

    public record UpdateStockRequest(
            String name,
            String warehouse,
            Integer stockQty,
            Integer reorderLevel,
            BigDecimal unitPriceUsd
    ) {}

    private final Map<String, StockItem> items = new ConcurrentHashMap<>();
    private final AtomicInteger seq = new AtomicInteger(2004);

    @Value("${gatehouse.gateway-public-url:http://localhost:9090}")
    private String gatewayPublicUrl;

    public InventoryController() {
        seed("INV-2001", "SRV-A100", "rackmount Edge Compute Node", "Hardware", "SG-West-1", 18, 5, "3450.00");
        seed("INV-2002", "OPT-SFP28", "25GbE SFP28 Optical Transceiver", "Networking", "SG-West-1", 64, 20, "145.00");
        seed("INV-2003", "PWR-UPS3K", "3kVA Lithium Rack UPS", "Power", "MN-Central-2", 4, 8, "1290.00");
        seed("INV-2004", "NVME-7T6", "7.68TB Enterprise U.3 NVMe SSD", "Storage", "MN-Central-2", 29, 10, "780.00");
    }

    private void seed(String id, String sku, String name, String cat, String wh, int qty, int reorder, String price) {
        items.put(id, new StockItem(
                id,
                sku,
                name.substring(0, 1).toUpperCase(Locale.ROOT) + name.substring(1),
                cat,
                wh,
                qty,
                reorder,
                new BigDecimal(price),
                "bootstrap",
                Instant.now().minusSeconds(900)
        ));
    }

    @GetMapping("/ui-config")
    public Map<String, Object> uiConfig() {
        return Map.of(
                "gatewayUrl", gatewayPublicUrl,
                "serviceName", "Gatehouse Inventory Portal"
        );
    }

    @GetMapping("/inventory/health")
    public Map<String, Object> health(HttpServletRequest req) {
        return Map.of(
                "service", "inventory-service",
                "status", "UP",
                "publicRoute", true,
                "gatewayIdentity", extractCaller(req),
                "timestamp", Instant.now().toString()
        );
    }

    @GetMapping("/inventory")
    public Map<String, Object> listInventory(HttpServletRequest req) {
        List<StockItem> list = items.values().stream()
                .sorted(Comparator.comparing(StockItem::id))
                .toList();
        long lowStockCount = list.stream().filter(i -> i.stockQty() <= i.reorderLevel()).count();
        return Map.of(
                "items", list,
                "count", list.size(),
                "lowStockCount", lowStockCount,
                "verifiedGatewayIdentity", extractCaller(req)
        );
    }

    @GetMapping("/inventory/{id}")
    public ResponseEntity<Map<String, Object>> getItem(@PathVariable String id, HttpServletRequest req) {
        StockItem item = items.get(id);
        if (item == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Not Found", "message", "Inventory item not found: " + id));
        }
        return ResponseEntity.ok(Map.of("item", item, "verifiedGatewayIdentity", extractCaller(req)));
    }

    @PostMapping("/inventory")
    public ResponseEntity<Map<String, Object>> createItem(@RequestBody CreateStockRequest body, HttpServletRequest req) {
        String id = "INV-" + seq.incrementAndGet();
        String actor = actorEmail(req);
        StockItem created = new StockItem(
                id,
                body.sku() == null || body.sku().isBlank() ? "SKU-" + id.substring(4) : body.sku().trim().toUpperCase(Locale.ROOT),
                body.name() == null || body.name().isBlank() ? "Unnamed Item" : body.name().trim(),
                body.category() == null || body.category().isBlank() ? "General" : body.category().trim(),
                body.warehouse() == null || body.warehouse().isBlank() ? "SG-West-1" : body.warehouse().trim(),
                body.stockQty() == null ? 0 : Math.max(0, body.stockQty()),
                body.reorderLevel() == null ? 5 : Math.max(0, body.reorderLevel()),
                body.unitPriceUsd() == null ? new BigDecimal("99.00") : body.unitPriceUsd(),
                actor,
                Instant.now()
        );
        items.put(id, created);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Map.of("item", created, "verifiedGatewayIdentity", extractCaller(req)));
    }

    @PatchMapping("/inventory/{id}")
    public ResponseEntity<Map<String, Object>> updateItem(
            @PathVariable String id,
            @RequestBody UpdateStockRequest body,
            HttpServletRequest req
    ) {
        StockItem existing = items.get(id);
        if (existing == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Not Found", "message", "Inventory item not found: " + id));
        }
        StockItem updated = new StockItem(
                existing.id(),
                existing.sku(),
                body.name() != null && !body.name().isBlank() ? body.name().trim() : existing.name(),
                existing.category(),
                body.warehouse() != null && !body.warehouse().isBlank() ? body.warehouse().trim() : existing.warehouse(),
                body.stockQty() != null ? Math.max(0, body.stockQty()) : existing.stockQty(),
                body.reorderLevel() != null ? Math.max(0, body.reorderLevel()) : existing.reorderLevel(),
                body.unitPriceUsd() != null ? body.unitPriceUsd() : existing.unitPriceUsd(),
                actorEmail(req),
                Instant.now()
        );
        items.put(id, updated);
        return ResponseEntity.ok(Map.of("item", updated, "verifiedGatewayIdentity", extractCaller(req)));
    }

    @DeleteMapping("/inventory/{id}")
    public ResponseEntity<Map<String, Object>> deleteItem(@PathVariable String id, HttpServletRequest req) {
        StockItem removed = items.remove(id);
        if (removed == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                    .body(Map.of("error", "Not Found", "message", "Inventory item not found: " + id));
        }
        return ResponseEntity.ok(Map.of("deleted", true, "id", id, "verifiedGatewayIdentity", extractCaller(req)));
    }

    private static String actorEmail(HttpServletRequest req) {
        String email = req.getHeader("x-user-email");
        return (email == null || email.isBlank()) ? "unknown" : email;
    }

    private static Map<String, Object> extractCaller(HttpServletRequest req) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("userId", Optional.ofNullable(req.getHeader("x-user-id")).orElse(""));
        m.put("email", Optional.ofNullable(req.getHeader("x-user-email")).orElse(""));
        m.put("name", Optional.ofNullable(req.getHeader("x-user-name")).orElse(""));
        m.put("roles", Optional.ofNullable(req.getHeader("x-user-roles")).orElse(""));
        m.put("signedTimestamp", Optional.ofNullable(req.getHeader("x-gateway-timestamp")).orElse(""));
        return m;
    }
}

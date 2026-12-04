package io.gatehouse.inventory.web;

import io.gatehouse.inventory.dto.StockroomDtos.*;
import io.gatehouse.inventory.service.StockroomService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

@RestController
@RequestMapping("/inventory")
public class StockroomController {

    private final StockroomService stockroomService;

    public StockroomController(StockroomService stockroomService) {
        this.stockroomService = stockroomService;
    }

    @GetMapping("/health")
    public Map<String, Object> health(HttpServletRequest req) {
        return Map.of(
                "service", "stockroom-inventory-service",
                "status", "UP",
                "publicRoute", true,
                "gatewayCaller", actorEmail(req),
                "timestamp", Instant.now().toString()
        );
    }

    // --- 1. Daily Balance ---
    @GetMapping("/daily-balance")
    public DailyBalanceResponse dailyBalance(
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date
    ) {
        return stockroomService.getDailyBalance(date);
    }

    // --- 2. Stock In ---
    @GetMapping("/stock-in/recent")
    public List<RecentDocumentView> recentStockIn() {
        return stockroomService.listRecentDocuments("in");
    }

    @PostMapping("/stock-in")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> recordStockIn(@RequestBody StockInRequest req, HttpServletRequest servletReq) {
        return stockroomService.recordStockIn(req, actorEmail(servletReq));
    }

    // --- 3. Stock Out ---
    @GetMapping("/stock-out/recent")
    public List<RecentDocumentView> recentStockOut() {
        return stockroomService.listRecentDocuments("out");
    }

    @PostMapping("/stock-out")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> recordStockOut(@RequestBody StockOutRequest req, HttpServletRequest servletReq) {
        return stockroomService.recordStockOut(req, actorEmail(servletReq));
    }

    // --- 4. Daily Count ---
    @GetMapping("/counts")
    public List<CountSessionView> listCounts() {
        return stockroomService.listCountHistory();
    }

    @PostMapping("/counts")
    @ResponseStatus(HttpStatus.CREATED)
    public CountSessionView postCount(@RequestBody PostCountRequest req, HttpServletRequest servletReq) {
        return stockroomService.postDailyCount(req, actorEmail(servletReq));
    }

    // --- 5. Stock Card / Movements ---
    @GetMapping("/movements")
    public StockCardResponse stockCard(
            @RequestParam(required = false) String productId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(required = false) String q
    ) {
        return stockroomService.getStockCard(productId, from, to, q);
    }

    // --- 6. Products Catalog ---
    @GetMapping("/products")
    public List<ProductView> listProducts() {
        return stockroomService.listProducts();
    }

    @PostMapping("/products")
    @ResponseStatus(HttpStatus.CREATED)
    public ProductView createProduct(@RequestBody CreateProductRequest req, HttpServletRequest servletReq) {
        return stockroomService.createProduct(req, actorEmail(servletReq));
    }

    @PutMapping("/products/{id}/pricing")
    public ProductView updateProductPricing(@PathVariable String id, @RequestBody UpdateProductPricingRequest req) {
        return stockroomService.updateProductPricing(id, req);
    }

    // --- 7. Multi-Price Tiers ---
    @GetMapping("/prices")
    public List<ProductPriceView> listAllPrices() {
        return stockroomService.listAllPrices();
    }

    @GetMapping("/products/{id}/prices")
    public List<ProductPriceView> listProductPrices(@PathVariable String id) {
        return stockroomService.listProductPrices(id);
    }

    @PostMapping("/products/{id}/prices")
    @ResponseStatus(HttpStatus.CREATED)
    public ProductPriceView addProductPrice(@PathVariable String id, @RequestBody ProductPriceInput req) {
        return stockroomService.addProductPrice(id, req);
    }

    @PutMapping("/products/{id}/prices/{priceId}")
    public ProductPriceView updateProductPrice(
            @PathVariable String id,
            @PathVariable String priceId,
            @RequestBody ProductPriceInput req
    ) {
        return stockroomService.updateProductPrice(id, priceId, req);
    }

    @DeleteMapping("/products/{id}/prices/{priceId}")
    public Map<String, Object> deleteProductPrice(@PathVariable String id, @PathVariable String priceId) {
        return stockroomService.deleteProductPrice(id, priceId);
    }

    private static String actorEmail(HttpServletRequest req) {
        String email = req.getHeader("x-user-email");
        return (email == null || email.isBlank()) ? "anonymous" : email;
    }

    @RestControllerAdvice
    public static class StockroomExceptionHandler {
        @ExceptionHandler(ResponseStatusException.class)
        public ResponseEntity<Map<String, Object>> handleStatus(ResponseStatusException ex) {
            int code = ex.getStatusCode().value();
            return ResponseEntity.status(ex.getStatusCode()).body(Map.of(
                    "status", code,
                    "error", ex.getStatusCode().toString(),
                    "message", ex.getReason() == null ? "Request failed" : ex.getReason(),
                    "timestamp", Instant.now().toString()
            ));
        }
    }
}

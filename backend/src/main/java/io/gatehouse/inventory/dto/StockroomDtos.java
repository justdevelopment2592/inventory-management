package io.gatehouse.inventory.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public final class StockroomDtos {
    private StockroomDtos() {}

    // --- Products ---
    public record ProductView(
            String id,
            String sku,
            String name,
            String unit,
            int reorderLevel,
            int onHand,
            String status
    ) {}

    public record CreateProductRequest(
            String sku,
            String name,
            String unit,
            Integer reorderLevel,
            Integer openingQty
    ) {}

    // --- Daily Balance ---
    public record DailyBalanceRow(
            String productId,
            String sku,
            String name,
            String unit,
            int reorderLevel,
            int beginning,
            int stockIn,
            int stockOut,
            int adjustment,
            int ending,
            String status
    ) {}

    public record DailyBalanceResponse(
            LocalDate date,
            int totalProducts,
            int needReorderCount,
            int receiptsCount,
            int issuesCount,
            List<DailyBalanceRow> rows
    ) {}

    // --- Stock In / Stock Out ---
    public record MovementLineInput(String productId, Integer qty) {}

    public record StockInRequest(
            LocalDate date,
            String refType,
            String refNo,
            String supplier,
            String note,
            List<MovementLineInput> lines
    ) {}

    public record StockOutRequest(
            LocalDate date,
            String refType,
            String refNo,
            String issuedTo,
            String reason,
            List<MovementLineInput> lines
    ) {}

    public record RecentDocumentView(
            LocalDate date,
            String refType,
            String refNo,
            String party,
            int itemCount,
            int totalQty,
            String createdBy
    ) {}

    // --- Daily Count ---
    public record CountLineInput(String productId, Integer countedQty) {}

    public record PostCountRequest(
            LocalDate date,
            String countedBy,
            List<CountLineInput> counts
    ) {}

    public record CountSessionView(
            String id,
            LocalDate date,
            String refNo,
            String countedBy,
            int itemsCounted,
            int itemsAdjusted,
            String createdBy,
            Instant createdAt
    ) {}

    // --- Stock Card / Ledger ---
    public record StockCardRow(
            String id,
            LocalDate date,
            String productId,
            String sku,
            String productName,
            String type,
            int qty,
            int signedQty,
            String refType,
            String refNo,
            String party,
            String note,
            String createdBy,
            Integer runningBalance
    ) {}

    public record StockCardResponse(
            String productId,
            LocalDate from,
            LocalDate to,
            Integer openingBalanceBeforeFrom,
            List<StockCardRow> rows
    ) {}
}

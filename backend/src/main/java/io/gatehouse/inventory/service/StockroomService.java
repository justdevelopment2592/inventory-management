package io.gatehouse.inventory.service;

import io.gatehouse.inventory.domain.CountSessionEntity;
import io.gatehouse.inventory.domain.MovementEntity;
import io.gatehouse.inventory.domain.ProductEntity;
import io.gatehouse.inventory.domain.ProductPriceEntity;
import io.gatehouse.inventory.dto.StockroomDtos.*;
import io.gatehouse.inventory.repo.CountSessionRepository;
import io.gatehouse.inventory.repo.MovementRepository;
import io.gatehouse.inventory.repo.ProductPriceRepository;
import io.gatehouse.inventory.repo.ProductRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class StockroomService {

    private static final Set<String> ALLOWED_IN_REFS = Set.of("Delivery receipt", "Supplier invoice");
    private static final Set<String> ALLOWED_OUT_REFS = Set.of("Issue slip", "Delivery receipt", "Sales invoice", "Return slip");

    private static final Comparator<ProductPriceView> TIER_COMPARATOR = Comparator
            .comparing(ProductPriceView::isDefault).reversed()
            .thenComparingInt(ProductPriceView::minQty)
            .thenComparing(ProductPriceView::tierName);

    private final ProductRepository productRepository;
    private final ProductPriceRepository productPriceRepository;
    private final MovementRepository movementRepository;
    private final CountSessionRepository countSessionRepository;

    public StockroomService(
            ProductRepository productRepository,
            ProductPriceRepository productPriceRepository,
            MovementRepository movementRepository,
            CountSessionRepository countSessionRepository
    ) {
        this.productRepository = productRepository;
        this.productPriceRepository = productPriceRepository;
        this.movementRepository = movementRepository;
        this.countSessionRepository = countSessionRepository;
    }

    public static int signedQty(MovementEntity m) {
        return "out".equalsIgnoreCase(m.getType()) ? -m.getQty() : m.getQty();
    }

    public static String computeStatus(int ending, int reorderLevel) {
        if (ending <= 0) return "OUT_OF_STOCK";
        if (ending <= reorderLevel) return "REORDER";
        return "OK";
    }

    public static BigDecimal computeMarginPct(BigDecimal cost, BigDecimal price) {
        BigDecimal c = cost == null ? BigDecimal.ZERO : cost;
        BigDecimal p = price == null ? BigDecimal.ZERO : price;
        if (p.compareTo(BigDecimal.ZERO) <= 0) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        return p.subtract(c)
                .multiply(BigDecimal.valueOf(100))
                .divide(p, 2, RoundingMode.HALF_UP);
    }

    private static BigDecimal nonNegativeMoney(BigDecimal val, String fieldName) {
        if (val == null) return BigDecimal.ZERO.setScale(2, RoundingMode.HALF_UP);
        if (val.compareTo(BigDecimal.ZERO) < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, fieldName + " cannot be negative");
        }
        return val.setScale(2, RoundingMode.HALF_UP);
    }

    private void validateNotFuture(LocalDate date) {
        if (date == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Date is required");
        }
        if (date.isAfter(LocalDate.now())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Dates cannot be in the future");
        }
    }

    private ProductPriceView toPriceView(ProductPriceEntity pr, ProductEntity p) {
        BigDecimal cost = p == null ? BigDecimal.ZERO : p.getUnitCost();
        return new ProductPriceView(
                pr.getId(),
                pr.getProductId(),
                p == null ? "?" : p.getSku(),
                p == null ? "(removed)" : p.getName(),
                p == null ? "" : p.getUnit(),
                cost,
                pr.getTierName(),
                pr.getMinQty(),
                pr.getPrice(),
                pr.getCurrency(),
                pr.isActive(),
                pr.isDefault(),
                computeMarginPct(cost, pr.getPrice())
        );
    }

    // =========================================================================
    // 1. Daily Balance
    // =========================================================================

    @Transactional(readOnly = true)
    public DailyBalanceResponse getDailyBalance(LocalDate date) {
        LocalDate target = (date == null) ? LocalDate.now() : date;
        validateNotFuture(target);

        List<ProductEntity> products = productRepository.findAllByOrderBySkuAsc();
        List<MovementEntity> allMovs = movementRepository.findAllByOrderByMovementDateAscCreatedAtAsc();

        Map<String, List<MovementEntity>> byProduct = allMovs.stream()
                .collect(Collectors.groupingBy(MovementEntity::getProductId));

        List<DailyBalanceRow> rows = new ArrayList<>();
        int needReorder = 0;
        BigDecimal totalStockValue = BigDecimal.ZERO;

        for (ProductEntity p : products) {
            List<MovementEntity> pMovs = byProduct.getOrDefault(p.getId(), List.of());
            int beginning = 0;
            int inSum = 0;
            int outSum = 0;
            int adjSum = 0;

            for (MovementEntity m : pMovs) {
                if (m.getMovementDate().isBefore(target)) {
                    beginning += signedQty(m);
                } else if (m.getMovementDate().isEqual(target)) {
                    if ("in".equalsIgnoreCase(m.getType())) inSum += m.getQty();
                    else if ("out".equalsIgnoreCase(m.getType())) outSum += m.getQty();
                    else if ("adj".equalsIgnoreCase(m.getType())) adjSum += m.getQty();
                }
            }
            int ending = beginning + inSum - outSum + adjSum;
            String status = computeStatus(ending, p.getReorderLevel());
            if (ending <= p.getReorderLevel()) needReorder++;

            BigDecimal cost = p.getUnitCost() == null ? BigDecimal.ZERO : p.getUnitCost();
            BigDecimal defPrice = p.getDefaultPrice() == null ? BigDecimal.ZERO : p.getDefaultPrice();
            BigDecimal stockVal = cost.multiply(BigDecimal.valueOf(Math.max(0, ending))).setScale(2, RoundingMode.HALF_UP);
            totalStockValue = totalStockValue.add(stockVal);

            rows.add(new DailyBalanceRow(
                    p.getId(), p.getSku(), p.getName(), p.getUnit(),
                    p.getReorderLevel(), cost, defPrice, stockVal,
                    beginning, inSum, outSum, adjSum, ending, status
            ));
        }

        int receiptsThatDay = (int) allMovs.stream()
                .filter(m -> m.getMovementDate().isEqual(target) && "in".equalsIgnoreCase(m.getType()))
                .map(m -> m.getRefType() + "|" + m.getRefNo() + "|" + Objects.toString(m.getParty(), ""))
                .distinct()
                .count();

        int issuesThatDay = (int) allMovs.stream()
                .filter(m -> m.getMovementDate().isEqual(target) && "out".equalsIgnoreCase(m.getType()))
                .map(m -> m.getRefType() + "|" + m.getRefNo() + "|" + Objects.toString(m.getParty(), ""))
                .distinct()
                .count();

        return new DailyBalanceResponse(
                target, products.size(), needReorder, receiptsThatDay, issuesThatDay,
                totalStockValue.setScale(2, RoundingMode.HALF_UP), rows
        );
    }

    // =========================================================================
    // 2. Stock In
    // =========================================================================

    @Transactional
    public Map<String, Object> recordStockIn(StockInRequest req, String actor) {
        LocalDate date = req.date() == null ? LocalDate.now() : req.date();
        validateNotFuture(date);

        String refType = req.refType() == null ? "" : req.refType().trim();
        String refNo = req.refNo() == null ? "" : req.refNo().trim();
        String supplier = req.supplier() == null ? "" : req.supplier().trim();

        if (!ALLOWED_IN_REFS.contains(refType)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Reference type must be Delivery receipt or Supplier invoice");
        }
        if (refNo.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Document no. is required");
        }
        if (supplier.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Supplier is required");
        }

        if (movementRepository.existsByTypeAndRefTypeIgnoreCaseAndRefNoIgnoreCaseAndPartyIgnoreCase("in", refType, refNo, supplier)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    refType + " " + refNo + " from " + supplier + " is already recorded");
        }

        List<MovementLineInput> validLines = sanitizeLines(req.lines());
        Map<String, ProductEntity> products = productRepository.findAll().stream()
                .collect(Collectors.toMap(ProductEntity::getId, p -> p));

        int totalQty = 0;
        for (MovementLineInput line : validLines) {
            if (!products.containsKey(line.productId())) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found: " + line.productId());
            }
            MovementEntity m = new MovementEntity();
            m.setId(UUID.randomUUID().toString());
            m.setMovementDate(date);
            m.setProductId(line.productId());
            m.setType("in");
            m.setQty(line.qty());
            m.setRefType(refType);
            m.setRefNo(refNo);
            m.setParty(supplier);
            m.setNote(req.note() == null ? "" : req.note().trim());
            m.setCreatedBy(actor);
            movementRepository.save(m);
            totalQty += line.qty();
        }
        return Map.of("saved", true, "type", "in", "refNo", refNo, "items", validLines.size(), "totalQty", totalQty);
    }

    // =========================================================================
    // 3. Stock Out (Requires selecting a Price Tier per line)
    // =========================================================================

    @Transactional
    public Map<String, Object> recordStockOut(StockOutRequest req, String actor) {
        LocalDate date = req.date() == null ? LocalDate.now() : req.date();
        validateNotFuture(date);

        String refType = req.refType() == null ? "" : req.refType().trim();
        String refNo = req.refNo() == null ? "" : req.refNo().trim();
        String issuedTo = req.issuedTo() == null ? "" : req.issuedTo().trim();

        if (!ALLOWED_OUT_REFS.contains(refType)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid stock-out reference document type");
        }
        if (refNo.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Document no. is required");
        }
        if (issuedTo.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Issued to / customer is required");
        }

        List<MovementLineInput> validLines = sanitizeLines(req.lines());
        Map<String, ProductEntity> products = productRepository.findAll().stream()
                .collect(Collectors.toMap(ProductEntity::getId, p -> p));
        Map<String, Integer> currentBalances = computeAllOnHandBalances();

        // Validate products, price tier selection, min qty, and stock availability
        Map<String, Integer> requestedByProduct = new HashMap<>();
        List<ProductPriceEntity> resolvedTiers = new ArrayList<>();

        for (MovementLineInput line : validLines) {
            ProductEntity p = products.get(line.productId());
            if (p == null) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found: " + line.productId());
            }
            if (line.priceTierId() == null || line.priceTierId().isBlank()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Select a price tier for " + p.getName() + " before saving stock out");
            }
            ProductPriceEntity tier = productPriceRepository.findByIdAndProductId(line.priceTierId().trim(), p.getId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST,
                            "Selected price tier is invalid for " + p.getName()));
            if (!tier.isActive()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Selected price tier '" + tier.getTierName() + "' is inactive");
            }
            if (line.qty() < tier.getMinQty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Price tier '" + tier.getTierName() + "' for " + p.getName()
                                + " requires minimum quantity of " + tier.getMinQty());
            }
            resolvedTiers.add(tier);
            requestedByProduct.merge(line.productId(), line.qty(), Integer::sum);
        }

        for (Map.Entry<String, Integer> entry : requestedByProduct.entrySet()) {
            int onHand = currentBalances.getOrDefault(entry.getKey(), 0);
            if (entry.getValue() > onHand) {
                ProductEntity p = products.get(entry.getKey());
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Not enough stock of " + p.getName() + " (requested " + entry.getValue() + ", on hand " + onHand + ")");
            }
        }

        int totalQty = 0;
        BigDecimal totalAmount = BigDecimal.ZERO;
        String reason = req.reason() == null || req.reason().isBlank() ? "Issue to branch" : req.reason().trim();

        for (int i = 0; i < validLines.size(); i++) {
            MovementLineInput line = validLines.get(i);
            ProductPriceEntity tier = resolvedTiers.get(i);
            BigDecimal unitPrice = tier.getPrice().setScale(2, RoundingMode.HALF_UP);
            BigDecimal lineTotal = unitPrice.multiply(BigDecimal.valueOf(line.qty())).setScale(2, RoundingMode.HALF_UP);

            MovementEntity m = new MovementEntity();
            m.setId(UUID.randomUUID().toString());
            m.setMovementDate(date);
            m.setProductId(line.productId());
            m.setType("out");
            m.setQty(line.qty());
            m.setPriceTierId(tier.getId());
            m.setPriceTierName(tier.getTierName());
            m.setUnitPrice(unitPrice);
            m.setLineTotal(lineTotal);
            m.setRefType(refType);
            m.setRefNo(refNo);
            m.setParty(issuedTo);
            m.setNote(reason);
            m.setCreatedBy(actor);
            movementRepository.save(m);

            totalQty += line.qty();
            totalAmount = totalAmount.add(lineTotal);
        }
        return Map.of(
                "saved", true,
                "type", "out",
                "refNo", refNo,
                "items", validLines.size(),
                "totalQty", totalQty,
                "totalAmount", totalAmount.setScale(2, RoundingMode.HALF_UP)
        );
    }

    @Transactional(readOnly = true)
    public List<RecentDocumentView> listRecentDocuments(String type) {
        List<MovementEntity> movs = movementRepository.findByTypeOrderByMovementDateDescCreatedAtDesc(type);
        Map<String, RecentDocumentView> grouped = new LinkedHashMap<>();
        for (MovementEntity m : movs) {
            String key = m.getMovementDate() + "|" + m.getRefType() + "|" + m.getRefNo() + "|" + Objects.toString(m.getParty(), "");
            BigDecimal lineAmt = m.getLineTotal() == null ? BigDecimal.ZERO : m.getLineTotal();
            RecentDocumentView prev = grouped.get(key);
            if (prev == null) {
                grouped.put(key, new RecentDocumentView(
                        m.getMovementDate(), m.getRefType(), m.getRefNo(),
                        m.getParty(), 1, m.getQty(), lineAmt.setScale(2, RoundingMode.HALF_UP), m.getCreatedBy()
                ));
            } else {
                grouped.put(key, new RecentDocumentView(
                        prev.date(), prev.refType(), prev.refNo(),
                        prev.party(), prev.itemCount() + 1, prev.totalQty() + m.getQty(),
                        prev.totalAmount().add(lineAmt).setScale(2, RoundingMode.HALF_UP), prev.createdBy()
                ));
            }
        }
        return new ArrayList<>(grouped.values());
    }

    // =========================================================================
    // 4. Daily Physical Count & Adjustments
    // =========================================================================

    @Transactional
    public CountSessionView postDailyCount(PostCountRequest req, String actor) {
        LocalDate date = req.date() == null ? LocalDate.now() : req.date();
        validateNotFuture(date);

        String countedBy = req.countedBy() == null ? "" : req.countedBy().trim();
        if (countedBy.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Counted by name is required");
        }
        if (req.counts() == null || req.counts().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter at least one counted quantity");
        }

        List<CountLineInput> validCounts = req.counts().stream()
                .filter(c -> c.productId() != null && !c.productId().isBlank() && c.countedQty() != null && c.countedQty() >= 0)
                .toList();
        if (validCounts.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter at least one valid counted quantity (>= 0)");
        }

        Map<String, Integer> systemBalAsOfDate = computeBalancesAsOf(date);
        String refNo = "CNT-" + date;
        int adjusted = 0;

        for (CountLineInput line : validCounts) {
            int sysBal = systemBalAsOfDate.getOrDefault(line.productId(), 0);
            int variance = line.countedQty() - sysBal;
            if (variance != 0) {
                MovementEntity adj = new MovementEntity();
                adj.setId(UUID.randomUUID().toString());
                adj.setMovementDate(date);
                adj.setProductId(line.productId());
                adj.setType("adj");
                adj.setQty(variance);
                adj.setRefType("Inventory count");
                adj.setRefNo(refNo);
                adj.setParty("");
                adj.setNote("Counted by " + countedBy);
                adj.setCreatedBy(actor);
                movementRepository.save(adj);
                adjusted++;
            }
        }

        CountSessionEntity session = new CountSessionEntity();
        session.setId(UUID.randomUUID().toString());
        session.setCountDate(date);
        session.setRefNo(refNo);
        session.setCountedBy(countedBy);
        session.setItemsCounted(validCounts.size());
        session.setItemsAdjusted(adjusted);
        session.setCreatedBy(actor);
        countSessionRepository.save(session);

        return new CountSessionView(
                session.getId(), session.getCountDate(), session.getRefNo(), session.getCountedBy(),
                session.getItemsCounted(), session.getItemsAdjusted(), session.getCreatedBy(), session.getCreatedAt()
        );
    }

    @Transactional(readOnly = true)
    public List<CountSessionView> listCountHistory() {
        return countSessionRepository.findAllByOrderByCountDateDescCreatedAtDesc().stream()
                .map(c -> new CountSessionView(
                        c.getId(), c.getCountDate(), c.getRefNo(), c.getCountedBy(),
                        c.getItemsCounted(), c.getItemsAdjusted(), c.getCreatedBy(), c.getCreatedAt()
                ))
                .toList();
    }

    // =========================================================================
    // 5. Stock Card / Traceable Movement History
    // =========================================================================

    @Transactional(readOnly = true)
    public StockCardResponse getStockCard(String productId, LocalDate from, LocalDate to, String q) {
        LocalDate fromDate = from == null ? LocalDate.now().minusDays(7) : from;
        LocalDate toDate = to == null ? LocalDate.now() : to;
        String pid = (productId == null || productId.isBlank()) ? null : productId.trim();
        String query = (q == null || q.isBlank()) ? null : q.trim().toLowerCase(Locale.ROOT);

        Map<String, ProductEntity> prodMap = productRepository.findAll().stream()
                .collect(Collectors.toMap(ProductEntity::getId, p -> p));
        List<MovementEntity> allMovs = movementRepository.findAllByOrderByMovementDateAscCreatedAtAsc();

        Integer openingBeforeFrom = null;
        int running = 0;
        if (pid != null) {
            for (MovementEntity m : allMovs) {
                if (pid.equals(m.getProductId()) && m.getMovementDate().isBefore(fromDate)) {
                    running += signedQty(m);
                }
            }
            openingBeforeFrom = running;
        }

        List<StockCardRow> rows = new ArrayList<>();
        for (MovementEntity m : allMovs) {
            if (pid != null && !pid.equals(m.getProductId())) continue;
            if (m.getMovementDate().isBefore(fromDate) || m.getMovementDate().isAfter(toDate)) continue;

            ProductEntity p = prodMap.get(m.getProductId());
            String sku = p == null ? "?" : p.getSku();
            String pname = p == null ? "(removed)" : p.getName();

            if (query != null) {
                String haystack = (m.getRefNo() + " " + m.getRefType() + " " + Objects.toString(m.getParty(), "")
                        + " " + Objects.toString(m.getNote(), "") + " " + Objects.toString(m.getPriceTierName(), "")
                        + " " + pname + " " + sku).toLowerCase(Locale.ROOT);
                if (!haystack.contains(query)) continue;
            }

            int s = signedQty(m);
            Integer runCol = null;
            if (pid != null) {
                running += s;
                runCol = running;
            }
            rows.add(new StockCardRow(
                    m.getId(), m.getMovementDate(), m.getProductId(), sku, pname,
                    m.getType(), m.getQty(), s,
                    m.getPriceTierName(), m.getUnitPrice(), m.getLineTotal(),
                    m.getRefType(), m.getRefNo(),
                    m.getParty(), m.getNote(), m.getCreatedBy(), runCol
            ));
        }

        return new StockCardResponse(pid, fromDate, toDate, openingBeforeFrom, rows);
    }

    // =========================================================================
    // 6. Product Catalog & Pricing
    // =========================================================================

    @Transactional(readOnly = true)
    public List<ProductView> listProducts() {
        Map<String, Integer> balances = computeAllOnHandBalances();
        List<ProductEntity> products = productRepository.findAllByOrderBySkuAsc();
        Map<String, ProductEntity> prodMap = products.stream().collect(Collectors.toMap(ProductEntity::getId, p -> p));
        Map<String, List<ProductPriceView>> pricesByProduct = productPriceRepository.findAllByOrderByProductIdAscMinQtyAscTierNameAsc().stream()
                .map(pr -> toPriceView(pr, prodMap.get(pr.getProductId())))
                .collect(Collectors.groupingBy(ProductPriceView::productId));

        return products.stream()
                .map(p -> {
                    List<ProductPriceView> sortedPrices = pricesByProduct.getOrDefault(p.getId(), List.of()).stream()
                            .sorted(TIER_COMPARATOR)
                            .toList();
                    return toProductView(p, balances.getOrDefault(p.getId(), 0), sortedPrices);
                })
                .toList();
    }

    @Transactional
    public ProductView createProduct(CreateProductRequest req, String actor) {
        String sku = req.sku() == null ? "" : req.sku().trim().toUpperCase(Locale.ROOT);
        String name = req.name() == null ? "" : req.name().trim();
        String unit = req.unit() == null ? "" : req.unit().trim();
        if (sku.isEmpty() || name.isEmpty() || unit.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "SKU, product name, and unit are required");
        }
        if (productRepository.existsBySkuIgnoreCase(sku)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "SKU already exists: " + sku);
        }

        BigDecimal unitCost = nonNegativeMoney(req.unitCost(), "Unit cost");
        BigDecimal defaultPrice = nonNegativeMoney(req.defaultPrice(), "Selling price");

        ProductEntity p = new ProductEntity();
        p.setId(UUID.randomUUID().toString());
        p.setSku(sku);
        p.setName(name);
        p.setUnit(unit);
        p.setReorderLevel(req.reorderLevel() == null ? 0 : Math.max(0, req.reorderLevel()));
        p.setUnitCost(unitCost);
        p.setDefaultPrice(defaultPrice);
        productRepository.save(p);

        // Always create the Default price tier in product_prices so multi-price includes Default
        List<ProductPriceView> savedPrices = new ArrayList<>();
        savedPrices.add(savePriceTierEntity(p, new ProductPriceInput("Default", 1, defaultPrice, "PHP", true, true)));

        if (req.prices() != null) {
            for (ProductPriceInput tier : req.prices()) {
                if (tier == null || tier.tierName() == null || tier.tierName().isBlank() || tier.price() == null) continue;
                if ("default".equalsIgnoreCase(tier.tierName().trim()) && (tier.minQty() == null || tier.minQty() == 1)) {
                    continue;
                }
                savedPrices.add(savePriceTierEntity(p, new ProductPriceInput(
                        tier.tierName(), tier.minQty(), tier.price(), tier.currency(), tier.active(), false
                )));
            }
        }

        int openQty = req.openingQty() == null ? 0 : Math.max(0, req.openingQty());
        if (openQty > 0) {
            MovementEntity openMov = new MovementEntity();
            openMov.setId(UUID.randomUUID().toString());
            openMov.setMovementDate(LocalDate.now());
            openMov.setProductId(p.getId());
            openMov.setType("in");
            openMov.setQty(openQty);
            openMov.setRefType("Opening balance");
            openMov.setRefNo("OPEN-" + sku);
            openMov.setParty("Opening stock");
            openMov.setNote("");
            openMov.setCreatedBy(actor);
            movementRepository.save(openMov);
        }

        savedPrices.sort(TIER_COMPARATOR);
        return toProductView(p, openQty, savedPrices);
    }

    @Transactional
    public ProductView updateProductPricing(String productId, UpdateProductPricingRequest req) {
        ProductEntity p = productRepository.findById(productId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found"));
        if (req.unitCost() != null) {
            p.setUnitCost(nonNegativeMoney(req.unitCost(), "Unit cost"));
        }
        if (req.defaultPrice() != null) {
            BigDecimal newDef = nonNegativeMoney(req.defaultPrice(), "Selling price");
            p.setDefaultPrice(newDef);
            // Sync the Default tier in product_prices
            List<ProductPriceEntity> existingTiers = productPriceRepository.findByProductIdOrderByMinQtyAscTierNameAsc(p.getId());
            Optional<ProductPriceEntity> defTier = existingTiers.stream().filter(ProductPriceEntity::isDefault).findFirst();
            if (defTier.isPresent()) {
                defTier.get().setPrice(newDef);
                productPriceRepository.save(defTier.get());
            } else {
                savePriceTierEntity(p, new ProductPriceInput("Default", 1, newDef, "PHP", true, true));
            }
        }
        productRepository.save(p);

        int onHand = computeAllOnHandBalances().getOrDefault(p.getId(), 0);
        List<ProductPriceView> prices = productPriceRepository.findByProductIdOrderByMinQtyAscTierNameAsc(p.getId()).stream()
                .map(pr -> toPriceView(pr, p))
                .sorted(TIER_COMPARATOR)
                .toList();
        return toProductView(p, onHand, prices);
    }

    // =========================================================================
    // 7. Multi-Price Tiers Management
    // =========================================================================

    @Transactional(readOnly = true)
    public List<ProductPriceView> listAllPrices() {
        Map<String, ProductEntity> prodMap = productRepository.findAll().stream()
                .collect(Collectors.toMap(ProductEntity::getId, p -> p));
        return productPriceRepository.findAllByOrderByProductIdAscMinQtyAscTierNameAsc().stream()
                .map(pr -> toPriceView(pr, prodMap.get(pr.getProductId())))
                .sorted(Comparator.comparing(ProductPriceView::sku).thenComparing(TIER_COMPARATOR))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ProductPriceView> listProductPrices(String productId) {
        ProductEntity p = productRepository.findById(productId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found"));
        return productPriceRepository.findByProductIdOrderByMinQtyAscTierNameAsc(productId).stream()
                .map(pr -> toPriceView(pr, p))
                .sorted(TIER_COMPARATOR)
                .toList();
    }

    @Transactional
    public ProductPriceView addProductPrice(String productId, ProductPriceInput req) {
        ProductEntity p = productRepository.findById(productId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found"));
        return savePriceTierEntity(p, req);
    }

    @Transactional
    public ProductPriceView updateProductPrice(String productId, String priceId, ProductPriceInput req) {
        ProductEntity p = productRepository.findById(productId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found"));
        ProductPriceEntity existing = productPriceRepository.findByIdAndProductId(priceId, productId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Price tier not found"));

        String tierName = req.tierName() == null ? existing.getTierName() : req.tierName().trim();
        if (tierName.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tier name is required");
        }
        int minQty = req.minQty() == null ? existing.getMinQty() : req.minQty();
        if (minQty < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Minimum quantity must be at least 1");
        }
        boolean keyChanged = !existing.getTierName().equalsIgnoreCase(tierName) || existing.getMinQty() != minQty;
        if (keyChanged && productPriceRepository.existsByProductIdAndTierNameIgnoreCaseAndMinQty(productId, tierName, minQty)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Price tier '" + tierName + "' with min qty " + minQty + " already exists for " + p.getSku());
        }

        if (req.active() != null && !req.active() && existing.isDefault()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Cannot disable the Default price tier. Set another active tier as Default first.");
        }

        existing.setTierName(tierName);
        existing.setMinQty(minQty);
        if (req.price() != null) {
            existing.setPrice(nonNegativeMoney(req.price(), "Tier price"));
        }
        if (req.currency() != null && !req.currency().isBlank()) {
            existing.setCurrency(req.currency().trim().toUpperCase(Locale.ROOT));
        }
        if (req.active() != null) {
            existing.setActive(req.active());
        }

        if (Boolean.TRUE.equals(req.isDefault())) {
            if (!existing.isActive()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot set an inactive tier as Default");
            }
            clearOtherDefaults(productId, existing.getId());
            existing.setDefault(true);
        }

        if (existing.isDefault()) {
            p.setDefaultPrice(existing.getPrice());
            productRepository.save(p);
        }

        productPriceRepository.save(existing);
        return toPriceView(existing, p);
    }

    @Transactional
    public Map<String, Object> deleteProductPrice(String productId, String priceId) {
        ProductPriceEntity existing = productPriceRepository.findByIdAndProductId(priceId, productId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Price tier not found"));
        if (existing.isDefault()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Cannot delete the Default price tier. Set another tier as Default first.");
        }
        productPriceRepository.delete(existing);
        return Map.of("deleted", true, "id", priceId, "productId", productId);
    }

    private void clearOtherDefaults(String productId, String keepId) {
        List<ProductPriceEntity> all = productPriceRepository.findByProductIdOrderByMinQtyAscTierNameAsc(productId);
        for (ProductPriceEntity t : all) {
            if (t.isDefault() && !t.getId().equals(keepId)) {
                t.setDefault(false);
                productPriceRepository.save(t);
            }
        }
    }

    private ProductPriceView savePriceTierEntity(ProductEntity p, ProductPriceInput req) {
        String tierName = req.tierName() == null ? "" : req.tierName().trim();
        if (tierName.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Price tier name is required");
        }
        int minQty = req.minQty() == null ? 1 : req.minQty();
        if (minQty < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Minimum quantity must be at least 1");
        }
        if (req.price() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Tier price is required");
        }
        BigDecimal price = nonNegativeMoney(req.price(), "Tier price");
        if (productPriceRepository.existsByProductIdAndTierNameIgnoreCaseAndMinQty(p.getId(), tierName, minQty)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Price tier '" + tierName + "' (min qty " + minQty + ") already exists for " + p.getSku());
        }

        boolean makeDefault = Boolean.TRUE.equals(req.isDefault());
        boolean active = req.active() == null || req.active();
        if (makeDefault && !active) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Default price tier must be active");
        }

        ProductPriceEntity entity = new ProductPriceEntity();
        entity.setId(UUID.randomUUID().toString());
        entity.setProductId(p.getId());
        entity.setTierName(tierName);
        entity.setMinQty(minQty);
        entity.setPrice(price);
        entity.setCurrency(req.currency() == null || req.currency().isBlank() ? "PHP" : req.currency().trim().toUpperCase(Locale.ROOT));
        entity.setActive(active);
        entity.setDefault(makeDefault);

        if (makeDefault) {
            clearOtherDefaults(p.getId(), entity.getId());
            p.setDefaultPrice(price);
            productRepository.save(p);
        }

        productPriceRepository.save(entity);
        return toPriceView(entity, p);
    }

    private ProductView toProductView(ProductEntity p, int onHand, List<ProductPriceView> prices) {
        BigDecimal cost = p.getUnitCost() == null ? BigDecimal.ZERO : p.getUnitCost();
        BigDecimal price = p.getDefaultPrice() == null ? BigDecimal.ZERO : p.getDefaultPrice();
        BigDecimal stockVal = cost.multiply(BigDecimal.valueOf(Math.max(0, onHand))).setScale(2, RoundingMode.HALF_UP);
        return new ProductView(
                p.getId(), p.getSku(), p.getName(), p.getUnit(),
                p.getReorderLevel(), cost, price,
                computeMarginPct(cost, price), stockVal,
                onHand, computeStatus(onHand, p.getReorderLevel()),
                prices
        );
    }

    private Map<String, Integer> computeAllOnHandBalances() {
        Map<String, Integer> map = new HashMap<>();
        for (MovementEntity m : movementRepository.findAll()) {
            map.merge(m.getProductId(), signedQty(m), Integer::sum);
        }
        return map;
    }

    private Map<String, Integer> computeBalancesAsOf(LocalDate date) {
        Map<String, Integer> map = new HashMap<>();
        for (MovementEntity m : movementRepository.findAll()) {
            if (!m.getMovementDate().isAfter(date)) {
                map.merge(m.getProductId(), signedQty(m), Integer::sum);
            }
        }
        return map;
    }

    private static List<MovementLineInput> sanitizeLines(List<MovementLineInput> lines) {
        if (lines == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Add at least one item with a positive quantity");
        }
        List<MovementLineInput> valid = lines.stream()
                .filter(l -> l.productId() != null && !l.productId().isBlank() && l.qty() != null && l.qty() > 0)
                .toList();
        if (valid.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Add at least one item with a positive quantity");
        }
        return valid;
    }
}

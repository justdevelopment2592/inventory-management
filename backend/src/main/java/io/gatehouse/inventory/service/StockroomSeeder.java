package io.gatehouse.inventory.service;

import io.gatehouse.inventory.domain.MovementEntity;
import io.gatehouse.inventory.domain.ProductEntity;
import io.gatehouse.inventory.domain.ProductPriceEntity;
import io.gatehouse.inventory.repo.MovementRepository;
import io.gatehouse.inventory.repo.ProductPriceRepository;
import io.gatehouse.inventory.repo.ProductRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.*;

@Component
public class StockroomSeeder implements CommandLineRunner {
    private static final Logger log = LoggerFactory.getLogger(StockroomSeeder.class);

    private final ProductRepository productRepository;
    private final ProductPriceRepository productPriceRepository;
    private final MovementRepository movementRepository;

    public StockroomSeeder(
            ProductRepository productRepository,
            ProductPriceRepository productPriceRepository,
            MovementRepository movementRepository
    ) {
        this.productRepository = productRepository;
        this.productPriceRepository = productPriceRepository;
        this.movementRepository = movementRepository;
    }

    @Override
    @Transactional
    public void run(String... args) {
        if (productRepository.count() > 0) return;

        Map<String, ProductEntity> p = new LinkedHashMap<>();
        p.put("p1", addProd("RICE-25", "Rice, 25 kg sack", "sack", 20, "1150.00", "1350.00"));
        p.put("p2", addProd("OIL-1L", "Cooking oil, 1 L", "bottle", 48, "92.00", "115.00"));
        p.put("p3", addProd("SUG-1K", "Sugar, 1 kg", "pack", 60, "64.00", "82.00"));
        p.put("p4", addProd("SARD-155", "Sardines in tomato sauce, 155 g", "can", 120, "21.50", "28.00"));
        p.put("p5", addProd("NOOD-60", "Instant noodles, 60 g", "pack", 200, "11.00", "15.00"));
        p.put("p6", addProd("WATER-500", "Bottled water, 500 ml", "bottle", 150, "9.50", "15.00"));
        p.put("p7", addProd("DET-1K", "Laundry detergent, 1 kg", "pack", 40, "118.00", "148.00"));
        p.put("p8", addProd("COF-3IN1", "Coffee 3-in-1, 30 sachets", "box", 24, "185.00", "230.00"));

        LocalDate today = LocalDate.now();
        addDoc(p, today.minusDays(6), "in", "Delivery receipt", "DR-20388", "Metro Grain Traders", "", Map.of("p1", 100, "p3", 200));
        addDoc(p, today.minusDays(6), "in", "Supplier invoice", "SI-77120", "Golden Oil Corp.", "", Map.of("p2", 240, "p4", 480));
        addDoc(p, today.minusDays(5), "in", "Delivery receipt", "DR-20395", "Nova Foods Inc.", "", Map.of("p5", 600, "p6", 480, "p7", 120, "p8", 72));
        addDoc(p, today.minusDays(4), "out", "Issue slip", "IS-0101", "Branch: Cubao", "Issue to branch", Map.of("p1", 30, "p2", 60, "p3", 50, "p5", 150));
        addDoc(p, today.minusDays(3), "out", "Issue slip", "IS-0102", "Branch: Fairview", "Issue to branch", Map.of("p4", 150, "p6", 200, "p7", 60));
        addDoc(p, today.minusDays(2), "in", "Supplier invoice", "SI-77241", "Golden Oil Corp.", "", Map.of("p2", 120));
        addDoc(p, today.minusDays(1), "out", "Issue slip", "IS-0103", "Branch: Cubao", "Issue to branch", Map.of("p1", 40, "p5", 300, "p6", 150, "p8", 30));
        addDoc(p, today, "out", "Issue slip", "IS-0104", "Branch: Novaliches", "Issue to branch", Map.of("p3", 70, "p4", 200));

        log.info("Seeded Stockroom with 8 products, multi-price tiers, and 7 days of sample receipts & issues.");
    }

    private ProductEntity addProd(String sku, String name, String unit, int reorderLevel, String cost, String price) {
        ProductEntity e = new ProductEntity();
        e.setId(UUID.randomUUID().toString());
        e.setSku(sku);
        e.setName(name);
        e.setUnit(unit);
        e.setReorderLevel(reorderLevel);
        e.setUnitCost(new BigDecimal(cost));
        e.setDefaultPrice(new BigDecimal(price));
        ProductEntity saved = productRepository.save(e);

        addTier(saved.getId(), "Default", 1, saved.getDefaultPrice(), true);
        addTier(saved.getId(), "Wholesale", 10, saved.getDefaultPrice().multiply(new BigDecimal("0.92")).setScale(2, RoundingMode.HALF_UP), false);
        addTier(saved.getId(), "Distributor", 50, saved.getDefaultPrice().multiply(new BigDecimal("0.86")).setScale(2, RoundingMode.HALF_UP), false);
        return saved;
    }

    private void addTier(String productId, String tierName, int minQty, BigDecimal price, boolean isDefault) {
        ProductPriceEntity pr = new ProductPriceEntity();
        pr.setId(UUID.randomUUID().toString());
        pr.setProductId(productId);
        pr.setTierName(tierName);
        pr.setMinQty(minQty);
        pr.setPrice(price);
        pr.setCurrency("PHP");
        pr.setActive(true);
        pr.setDefault(isDefault);
        productPriceRepository.save(pr);
    }

    private void addDoc(Map<String, ProductEntity> p, LocalDate date, String type, String refType,
                        String refNo, String party, String note, Map<String, Integer> lines) {
        for (Map.Entry<String, Integer> line : lines.entrySet()) {
            MovementEntity m = new MovementEntity();
            m.setId(UUID.randomUUID().toString());
            m.setMovementDate(date);
            m.setProductId(p.get(line.getKey()).getId());
            m.setType(type);
            m.setQty(line.getValue());
            m.setRefType(refType);
            m.setRefNo(refNo);
            m.setParty(party);
            m.setNote(note);
            m.setCreatedBy("bootstrap");
            movementRepository.save(m);
        }
    }
}

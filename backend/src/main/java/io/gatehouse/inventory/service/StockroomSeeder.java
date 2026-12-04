package io.gatehouse.inventory.service;

import io.gatehouse.inventory.domain.MovementEntity;
import io.gatehouse.inventory.domain.ProductEntity;
import io.gatehouse.inventory.repo.MovementRepository;
import io.gatehouse.inventory.repo.ProductRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

@Component
public class StockroomSeeder implements CommandLineRunner {
    private static final Logger log = LoggerFactory.getLogger(StockroomSeeder.class);

    private final ProductRepository productRepository;
    private final MovementRepository movementRepository;

    public StockroomSeeder(ProductRepository productRepository, MovementRepository movementRepository) {
        this.productRepository = productRepository;
        this.movementRepository = movementRepository;
    }

    @Override
    @Transactional
    public void run(String... args) {
        if (productRepository.count() > 0) return;

        Map<String, ProductEntity> p = new LinkedHashMap<>();
        p.put("p1", addProd("RICE-25", "Rice, 25 kg sack", "sack", 20));
        p.put("p2", addProd("OIL-1L", "Cooking oil, 1 L", "bottle", 48));
        p.put("p3", addProd("SUG-1K", "Sugar, 1 kg", "pack", 60));
        p.put("p4", addProd("SARD-155", "Sardines in tomato sauce, 155 g", "can", 120));
        p.put("p5", addProd("NOOD-60", "Instant noodles, 60 g", "pack", 200));
        p.put("p6", addProd("WATER-500", "Bottled water, 500 ml", "bottle", 150));
        p.put("p7", addProd("DET-1K", "Laundry detergent, 1 kg", "pack", 40));
        p.put("p8", addProd("COF-3IN1", "Coffee 3-in-1, 30 sachets", "box", 24));

        LocalDate today = LocalDate.now();
        addDoc(p, today.minusDays(6), "in", "Delivery receipt", "DR-20388", "Metro Grain Traders", "", Map.of("p1", 100, "p3", 200));
        addDoc(p, today.minusDays(6), "in", "Supplier invoice", "SI-77120", "Golden Oil Corp.", "", Map.of("p2", 240, "p4", 480));
        addDoc(p, today.minusDays(5), "in", "Delivery receipt", "DR-20395", "Nova Foods Inc.", "", Map.of("p5", 600, "p6", 480, "p7", 120, "p8", 72));
        addDoc(p, today.minusDays(4), "out", "Issue slip", "IS-0101", "Branch: Cubao", "Issue to branch", Map.of("p1", 30, "p2", 60, "p3", 50, "p5", 150));
        addDoc(p, today.minusDays(3), "out", "Issue slip", "IS-0102", "Branch: Fairview", "Issue to branch", Map.of("p4", 150, "p6", 200, "p7", 60));
        addDoc(p, today.minusDays(2), "in", "Supplier invoice", "SI-77241", "Golden Oil Corp.", "", Map.of("p2", 120));
        addDoc(p, today.minusDays(1), "out", "Issue slip", "IS-0103", "Branch: Cubao", "Issue to branch", Map.of("p1", 40, "p5", 300, "p6", 150, "p8", 30));
        addDoc(p, today, "out", "Issue slip", "IS-0104", "Branch: Novaliches", "Issue to branch", Map.of("p3", 70, "p4", 200));

        log.info("Seeded Stockroom with 8 products and 7 days of sample receipts & issues.");
    }

    private ProductEntity addProd(String sku, String name, String unit, int reorderLevel) {
        ProductEntity e = new ProductEntity();
        e.setId(UUID.randomUUID().toString());
        e.setSku(sku);
        e.setName(name);
        e.setUnit(unit);
        e.setReorderLevel(reorderLevel);
        return productRepository.save(e);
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

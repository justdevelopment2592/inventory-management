package io.gatehouse.inventory.repo;

import io.gatehouse.inventory.domain.ProductPriceEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ProductPriceRepository extends JpaRepository<ProductPriceEntity, String> {
    List<ProductPriceEntity> findByProductIdOrderByMinQtyAscTierNameAsc(String productId);
    List<ProductPriceEntity> findAllByOrderByProductIdAscMinQtyAscTierNameAsc();
    Optional<ProductPriceEntity> findByIdAndProductId(String id, String productId);
    boolean existsByProductIdAndTierNameIgnoreCaseAndMinQty(String productId, String tierName, int minQty);
}

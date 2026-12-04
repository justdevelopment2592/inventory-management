package io.gatehouse.inventory.repo;

import io.gatehouse.inventory.domain.ProductEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ProductRepository extends JpaRepository<ProductEntity, String> {
    boolean existsBySkuIgnoreCase(String sku);
    List<ProductEntity> findAllByOrderBySkuAsc();
}

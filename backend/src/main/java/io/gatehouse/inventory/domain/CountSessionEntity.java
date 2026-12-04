package io.gatehouse.inventory.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "count_sessions")
public class CountSessionEntity {
    @Id
    @Column(length = 36)
    private String id;

    @Column(name = "count_date", nullable = false)
    private LocalDate countDate;

    @Column(name = "ref_no", nullable = false, length = 120)
    private String refNo;

    @Column(name = "counted_by", nullable = false)
    private String countedBy;

    @Column(name = "items_counted", nullable = false)
    private int itemsCounted;

    @Column(name = "items_adjusted", nullable = false)
    private int itemsAdjusted;

    @Column(name = "created_by", nullable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public LocalDate getCountDate() { return countDate; }
    public void setCountDate(LocalDate countDate) { this.countDate = countDate; }
    public String getRefNo() { return refNo; }
    public void setRefNo(String refNo) { this.refNo = refNo; }
    public String getCountedBy() { return countedBy; }
    public void setCountedBy(String countedBy) { this.countedBy = countedBy; }
    public int getItemsCounted() { return itemsCounted; }
    public void setItemsCounted(int itemsCounted) { this.itemsCounted = itemsCounted; }
    public int getItemsAdjusted() { return itemsAdjusted; }
    public void setItemsAdjusted(int itemsAdjusted) { this.itemsAdjusted = itemsAdjusted; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}

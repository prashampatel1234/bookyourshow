package com.bookyourshow.notification.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import lombok.Data;
import lombok.EqualsAndHashCode;
import lombok.NoArgsConstructor;

/**
 * Mirrors payload from bys.booking.cancelled (producers.ts → enqueueBookingCancelled).
 * Same booking fields as booking.confirmed, plus why it was cancelled and the refund.
 */
@Data
@NoArgsConstructor
@EqualsAndHashCode(callSuper = true)
@JsonIgnoreProperties(ignoreUnknown = true)
public class BookingCancelledEvent extends BookingConfirmedEvent {
    /** CONFIRMED (a paid ticket was cancelled) or PENDING/EXPIRED (a late payment was auto-refunded) */
    private String previousStatus;
    private String reason;
    /** Razorpay refund id (test mode); null when nothing was charged */
    private String refundId;
}

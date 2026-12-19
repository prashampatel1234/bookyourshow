package com.bookyourshow.notification.consumer;

import com.bookyourshow.notification.dto.BookingCancelledEvent;
import com.bookyourshow.notification.dto.BookingConfirmedEvent;
import com.bookyourshow.notification.dto.PasswordResetEvent;
import com.bookyourshow.notification.dto.UserSignupEvent;
import com.bookyourshow.notification.service.EmailService;
import com.bookyourshow.notification.support.InvalidEventException;
import com.bookyourshow.notification.support.ProcessedEventStore;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

import java.util.function.Consumer;

/**
 * One listener per topic. Each handler either returns (offset committed) or
 * throws: {@link InvalidEventException} / JSON errors go straight to the DLT,
 * anything else is retried with back-off first (see KafkaConsumerConfig).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class NotificationConsumer {

    private final EmailService emailService;
    private final ObjectMapper objectMapper;
    private final ProcessedEventStore processed;

    @KafkaListener(topics = "bys.booking.confirmed")
    public void onBookingConfirmed(ConsumerRecord<String, String> record) {
        handle(record, BookingConfirmedEvent.class, e -> {
            requireEmail(e.getUserEmail(), "userEmail");
            emailService.sendBookingConfirmation(e);
        });
    }

    @KafkaListener(topics = "bys.booking.cancelled")
    public void onBookingCancelled(ConsumerRecord<String, String> record) {
        handle(record, BookingCancelledEvent.class, e -> {
            requireEmail(e.getUserEmail(), "userEmail");
            emailService.sendBookingCancellation(e);
        });
    }

    @KafkaListener(topics = "bys.user.signup")
    public void onUserSignup(ConsumerRecord<String, String> record) {
        handle(record, UserSignupEvent.class, e -> {
            requireEmail(e.getEmail(), "email");
            emailService.sendWelcomeEmail(e);
        });
    }

    @KafkaListener(topics = "bys.user.password-reset")
    public void onPasswordReset(ConsumerRecord<String, String> record) {
        handle(record, PasswordResetEvent.class, e -> {
            requireEmail(e.getEmail(), "email");
            if (e.getResetToken() == null || e.getResetToken().isBlank()) {
                throw new InvalidEventException("password-reset event without resetToken");
            }
            emailService.sendPasswordResetEmail(e);
        });
    }

    // Payment events carry no customer email (booking.confirmed / .cancelled do);
    // they are consumed so the topics have a live subscriber and show up in lag metrics.
    @KafkaListener(topics = {"bys.payment.verified", "bys.payment.refunded"})
    public void onPaymentEvent(ConsumerRecord<String, String> record) {
        log.info("Payment event {} for booking {}", record.topic(), record.key());
    }

    // ── shared flow: parse → skip duplicates → act → remember ───────────────
    <T> void handle(ConsumerRecord<String, String> record, Class<T> type, Consumer<T> action) {
        if (record.value() == null) throw new InvalidEventException("empty message on " + record.topic());
        JsonNode tree = objectMapper.readTree(record.value());
        String eventId = eventId(record, tree);

        if (processed.alreadyProcessed(eventId)) {
            log.info("Skipping duplicate event {} on {}", eventId, record.topic());
            return;
        }
        T event = objectMapper.treeToValue(tree, type);
        action.accept(event);
        processed.markProcessed(eventId);
        log.info("Handled {} [event={}, key={}]", record.topic(), eventId, record.key());
    }

    /** The outbox row id: header first, then the payload's _meta block. */
    static String eventId(ConsumerRecord<String, String> record, JsonNode tree) {
        var header = record.headers().lastHeader("event-id");
        if (header != null) return new String(header.value(), java.nio.charset.StandardCharsets.UTF_8);
        JsonNode meta = tree.path("_meta").path("eventId");
        return meta.isString() ? meta.asString() : null;
    }

    private static void requireEmail(String email, String field) {
        if (email == null || email.isBlank() || !email.contains("@")) {
            throw new InvalidEventException("event has no usable " + field);
        }
    }
}

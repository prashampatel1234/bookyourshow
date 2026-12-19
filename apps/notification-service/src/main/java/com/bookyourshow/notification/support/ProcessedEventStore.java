package com.bookyourshow.notification.support;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;

/**
 * Remembers which event ids have been handled, so a re-delivered event
 * (the API's outbox is at-least-once) does not send a second email.
 *
 * <p>Best effort by design: if Redis is unreachable we log and carry on, since a
 * rare duplicate email is better than a missing ticket.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ProcessedEventStore {

    private static final String PREFIX = "bys:notification:processed:";

    private final StringRedisTemplate redis;

    @Value("${app.idempotency.ttl-days:7}")
    private long ttlDays;

    public boolean alreadyProcessed(String eventId) {
        if (eventId == null) return false;
        try {
            return Boolean.TRUE.equals(redis.hasKey(PREFIX + eventId));
        } catch (RuntimeException e) {
            log.warn("Idempotency check unavailable ({}), processing event {} anyway", e.getMessage(), eventId);
            return false;
        }
    }

    public void markProcessed(String eventId) {
        if (eventId == null) return;
        try {
            redis.opsForValue().set(PREFIX + eventId, "1", Duration.ofDays(ttlDays));
        } catch (RuntimeException e) {
            log.warn("Could not record event {} as processed: {}", eventId, e.getMessage());
        }
    }
}

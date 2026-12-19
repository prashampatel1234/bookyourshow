package com.bookyourshow.notification.consumer;

import com.bookyourshow.notification.dto.BookingCancelledEvent;
import com.bookyourshow.notification.dto.BookingConfirmedEvent;
import com.bookyourshow.notification.service.EmailService;
import com.bookyourshow.notification.support.EmailDeliveryException;
import com.bookyourshow.notification.support.InvalidEventException;
import com.bookyourshow.notification.support.ProcessedEventStore;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class NotificationConsumerTest {

    private final EmailService email = mock(EmailService.class);
    private final ProcessedEventStore processed = mock(ProcessedEventStore.class);
    private NotificationConsumer consumer;

    private static final String CONFIRMED = """
            {"bookingId":"BYS-ABC123","userEmail":"a@test.local","userName":"Asha","movieTitle":"Wildwood",
             "seats":[{"id":"B1","tier":"Classic","price":195}],"totalAmount":195,
             "showDate":"2026-12-12T00:00:00.000Z","showTime":"09:00 PM","screen":"Screen 1",
             "theater":"PVR INOX","city":"Ahmedabad","address":null,
             "_meta":{"eventId":"evt-meta","schemaVersion":1}}""";

    @BeforeEach
    void setUp() {
        consumer = new NotificationConsumer(email, new ObjectMapper(), processed);
    }

    private static ConsumerRecord<String, String> record(String topic, String value, String eventIdHeader) {
        ConsumerRecord<String, String> r = new ConsumerRecord<>(topic, 0, 0L, "key", value);
        if (eventIdHeader != null) r.headers().add("event-id", eventIdHeader.getBytes(StandardCharsets.UTF_8));
        return r;
    }

    @Test
    void sendsTheTicketEmailAndRemembersTheEvent() throws Exception {
        consumer.onBookingConfirmed(record("bys.booking.confirmed", CONFIRMED, "evt-1"));

        ArgumentCaptor<BookingConfirmedEvent> sent = ArgumentCaptor.forClass(BookingConfirmedEvent.class);
        verify(email).sendBookingConfirmation(sent.capture());
        assertThat(sent.getValue().getUserName()).isEqualTo("Asha");
        verify(processed).markProcessed("evt-1"); // header wins over _meta
    }

    @Test
    void fallsBackToTheEventIdInsideThePayload() throws Exception {
        consumer.onBookingConfirmed(record("bys.booking.confirmed", CONFIRMED, null));
        verify(processed).markProcessed("evt-meta");
    }

    @Test
    void skipsAnEventThatWasAlreadyHandled() throws Exception {
        when(processed.alreadyProcessed("evt-1")).thenReturn(true);

        consumer.onBookingConfirmed(record("bys.booking.confirmed", CONFIRMED, "evt-1"));

        verifyNoInteractions(email);
        verify(processed, never()).markProcessed(any());
    }

    @Test
    void lettingAnSmtpFailureEscapeSoItIsRetried() {
        doThrow(new EmailDeliveryException("smtp down", null)).when(email).sendBookingConfirmation(any());

        assertThatThrownBy(() -> consumer.onBookingConfirmed(record("bys.booking.confirmed", CONFIRMED, "evt-1")))
                .isInstanceOf(EmailDeliveryException.class);
        verify(processed, never()).markProcessed(any()); // a retry must send it again
    }

    @Test
    void rejectsAnEventWithoutARecipient() {
        String noEmail = CONFIRMED.replace("\"a@test.local\"", "null");
        assertThatThrownBy(() -> consumer.onBookingConfirmed(record("bys.booking.confirmed", noEmail, "evt-2")))
                .isInstanceOf(InvalidEventException.class);
        verifyNoInteractions(email);
    }

    @Test
    void rejectsMalformedJson() {
        assertThatThrownBy(() -> consumer.onUserSignup(record("bys.user.signup", "{not json", "evt-3")))
                .isInstanceOf(JacksonException.class);
    }

    @Test
    void sendsTheCancellationEmailWithRefundDetails() throws Exception {
        String cancelled = CONFIRMED.replace("\"address\":null",
                "\"address\":null,\"previousStatus\":\"CONFIRMED\",\"reason\":\"Cancelled by user\",\"refundId\":\"rfnd_123\"");

        consumer.onBookingCancelled(record("bys.booking.cancelled", cancelled, "evt-4"));

        ArgumentCaptor<BookingCancelledEvent> sent = ArgumentCaptor.forClass(BookingCancelledEvent.class);
        verify(email).sendBookingCancellation(sent.capture());
        assertThat(sent.getValue().getRefundId()).isEqualTo("rfnd_123");
        assertThat(sent.getValue().getMovieTitle()).isEqualTo("Wildwood");
    }

    @Test
    void refusesAPasswordResetWithoutAToken() {
        String reset = "{\"userId\":\"u1\",\"email\":\"a@test.local\",\"name\":\"A\"}";
        assertThatThrownBy(() -> consumer.onPasswordReset(record("bys.user.password-reset", reset, "evt-5")))
                .isInstanceOf(InvalidEventException.class);
    }
}

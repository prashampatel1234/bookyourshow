package com.bookyourshow.notification.integration;

import com.bookyourshow.notification.service.EmailService;
import com.bookyourshow.notification.support.EmailDeliveryException;
import com.bookyourshow.notification.support.ProcessedEventStore;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.header.Header;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.test.EmbeddedKafkaBroker;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.kafka.test.utils.KafkaTestUtils;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

/**
 * Real Kafka (embedded broker), real listener containers and error handler;
 * only the email sender and the Redis-backed idempotency store are mocked.
 */
@SpringBootTest(properties = {
        "spring.kafka.bootstrap-servers=${spring.embedded.kafka.brokers}",
        "app.kafka.retry.initial-interval-ms=50",
        "app.kafka.retry.max-retries=2",
})
@EmbeddedKafka(partitions = 1, topics = {
        "bys.user.signup", "bys.user.signup.DLT", "bys.booking.confirmed", "bys.booking.confirmed.DLT"})
class RetryAndDeadLetterTest {

    @Autowired KafkaTemplate<String, String> template;
    @Autowired EmbeddedKafkaBroker broker;
    @MockitoBean EmailService email;
    @MockitoBean ProcessedEventStore processed;

    private Consumer<String, String> dltConsumer(String topic) {
        Map<String, Object> props = KafkaTestUtils.consumerProps("dlt-reader-" + topic, "true", broker);
        props.put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        props.put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        Consumer<String, String> c = new DefaultKafkaConsumerFactory<String, String>(props).createConsumer();
        broker.consumeFromAnEmbeddedTopic(c, topic);
        return c;
    }

    @Test
    void malformedEventsGoStraightToTheDeadLetterTopic() {
        try (Consumer<String, String> dlt = dltConsumer("bys.user.signup.DLT")) {
            template.send("bys.user.signup", "u1", "{definitely not json");

            ConsumerRecord<String, String> dead = KafkaTestUtils.getSingleRecord(dlt, "bys.user.signup.DLT", Duration.ofSeconds(20));
            assertThat(dead.value()).isEqualTo("{definitely not json");
            Header cause = dead.headers().lastHeader("kafka_dlt-exception-fqcn");
            assertThat(new String(cause.value(), StandardCharsets.UTF_8)).contains("ListenerExecutionFailedException");
            verifyNoInteractions(email); // not retried, never reached the sender
        }
    }

    @Test
    void aTransientSmtpFailureIsRetriedAndThenSucceeds() {
        AtomicInteger calls = new AtomicInteger();
        doAnswer(inv -> {
            if (calls.incrementAndGet() == 1) throw new EmailDeliveryException("smtp hiccup", null);
            return null;
        }).when(email).sendWelcomeEmail(any());

        template.send("bys.user.signup", "u2", "{\"userId\":\"u2\",\"name\":\"B\",\"email\":\"b@test.local\",\"_meta\":{\"eventId\":\"e-2\"}}");

        verify(email, timeout(15_000).times(2)).sendWelcomeEmail(any());
        verify(processed, timeout(5_000)).markProcessed("e-2");
    }

    @Test
    void anEmailThatKeepsFailingEndsUpInTheDeadLetterTopicAfterRetries() {
        doThrow(new EmailDeliveryException("smtp down", null)).when(email).sendBookingConfirmation(any());

        try (Consumer<String, String> dlt = dltConsumer("bys.booking.confirmed.DLT")) {
            template.send("bys.booking.confirmed", "BYS-1",
                    "{\"bookingId\":\"BYS-1\",\"userEmail\":\"c@test.local\",\"_meta\":{\"eventId\":\"e-3\"}}");

            ConsumerRecord<String, String> dead = KafkaTestUtils.getSingleRecord(dlt, "bys.booking.confirmed.DLT", Duration.ofSeconds(20));
            assertThat(dead.key()).isEqualTo("BYS-1");
            assertThat(new String(dead.headers().lastHeader("kafka_dlt-exception-message").value(), StandardCharsets.UTF_8))
                    .contains("smtp down");
            verify(email, times(3)).sendBookingConfirmation(any()); // first try + 2 retries
            verify(processed, never()).markProcessed("e-3");
        }
    }
}

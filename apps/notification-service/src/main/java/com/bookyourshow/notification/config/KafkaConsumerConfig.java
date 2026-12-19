package com.bookyourshow.notification.config;

import com.bookyourshow.notification.support.InvalidEventException;
import tools.jackson.core.JacksonException;
import lombok.extern.slf4j.Slf4j;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.apache.kafka.common.serialization.StringSerializer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.annotation.EnableKafka;
import org.springframework.kafka.config.ConcurrentKafkaListenerContainerFactory;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.ConsumerFactory;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaAdmin;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.core.ProducerFactory;
import org.springframework.kafka.listener.ContainerProperties;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.support.ExponentialBackOffWithMaxRetries;

import java.util.HashMap;
import java.util.Map;

/**
 * Consumer wiring.
 *
 * <ul>
 *   <li>Offsets are committed per record, only after the listener returns or the
 *       record has been dead-lettered, so a crash mid-email re-delivers it.</li>
 *   <li>Transient failures (SMTP down, Redis hiccup) are retried in place with
 *       exponential back-off: 1 s, 2 s, 4 s, 8 s.</li>
 *   <li>A record that still fails, or one that can never succeed (unparseable
 *       JSON, missing recipient), goes to {@code <topic>.DLT} with the exception
 *       in its headers, and the partition moves on. No poison-pill loops, no
 *       silent drops.</li>
 * </ul>
 */
@Slf4j
@EnableKafka
@Configuration
public class KafkaConsumerConfig {

    public static final String[] TOPICS = {
            "bys.booking.confirmed",
            "bys.booking.cancelled",
            "bys.payment.verified",
            "bys.payment.refunded",
            "bys.user.signup",
            "bys.user.password-reset",
    };

    @Value("${spring.kafka.bootstrap-servers}")
    private String bootstrapServers;

    @Value("${spring.kafka.consumer.group-id}")
    private String groupId;

    @Value("${app.kafka.retry.initial-interval-ms:1000}")
    private long initialIntervalMs;

    @Value("${app.kafka.retry.max-retries:4}")
    private int maxRetries;

    @Bean
    public ConsumerFactory<String, String> consumerFactory() {
        Map<String, Object> props = new HashMap<>();
        props.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);
        props.put(ConsumerConfig.GROUP_ID_CONFIG, groupId);
        props.put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        props.put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        props.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        props.put(ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false);
        return new DefaultKafkaConsumerFactory<>(props);
    }

    @Bean
    public ProducerFactory<String, String> dltProducerFactory() {
        Map<String, Object> props = new HashMap<>();
        props.put(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);
        props.put(ProducerConfig.KEY_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
        props.put(ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
        props.put(ProducerConfig.ACKS_CONFIG, "all");
        props.put(ProducerConfig.ENABLE_IDEMPOTENCE_CONFIG, true);
        return new DefaultKafkaProducerFactory<>(props);
    }

    @Bean
    public KafkaTemplate<String, String> dltTemplate(ProducerFactory<String, String> dltProducerFactory) {
        return new KafkaTemplate<>(dltProducerFactory);
    }

    @Bean
    public DefaultErrorHandler errorHandler(KafkaTemplate<String, String> dltTemplate) {
        DeadLetterPublishingRecoverer recoverer = new DeadLetterPublishingRecoverer(dltTemplate,
                (record, ex) -> {
                    log.error("Dead-lettering {}-{}@{} after failure: {}",
                            record.topic(), record.partition(), record.offset(), rootMessage(ex));
                    // Same partition number as the source; DLT topics are created with matching counts
                    return new TopicPartition(record.topic() + ".DLT", record.partition());
                });

        ExponentialBackOffWithMaxRetries backOff = new ExponentialBackOffWithMaxRetries(maxRetries);
        backOff.setInitialInterval(initialIntervalMs);
        backOff.setMultiplier(2.0);
        backOff.setMaxInterval(30_000);

        DefaultErrorHandler handler = new DefaultErrorHandler(recoverer, backOff);
        // Retrying these can never help: straight to the DLT
        handler.addNotRetryableExceptions(InvalidEventException.class, JacksonException.class);
        handler.setCommitRecovered(true);
        return handler;
    }

    @Bean
    public ConcurrentKafkaListenerContainerFactory<String, String> kafkaListenerContainerFactory(
            ConsumerFactory<String, String> consumerFactory, DefaultErrorHandler errorHandler) {
        ConcurrentKafkaListenerContainerFactory<String, String> factory = new ConcurrentKafkaListenerContainerFactory<>();
        factory.setConsumerFactory(consumerFactory);
        factory.setCommonErrorHandler(errorHandler);
        factory.getContainerProperties().setAckMode(ContainerProperties.AckMode.RECORD);
        return factory;
    }

    // ── Topics (created on startup if missing; existing ones are left alone) ──
    @Bean
    public KafkaAdmin.NewTopics topics(@Value("${app.kafka.partitions:1}") int partitions,
                                       @Value("${app.kafka.replicas:1}") short replicas) {
        NewTopic[] all = new NewTopic[TOPICS.length * 2];
        for (int i = 0; i < TOPICS.length; i++) {
            all[2 * i] = TopicBuilder.name(TOPICS[i]).partitions(partitions).replicas(replicas).build();
            all[2 * i + 1] = TopicBuilder.name(TOPICS[i] + ".DLT").partitions(partitions).replicas(replicas)
                    .config("retention.ms", String.valueOf(14L * 24 * 3600 * 1000)) // keep failures 14 days
                    .build();
        }
        return new KafkaAdmin.NewTopics(all);
    }

    private static String rootMessage(Throwable ex) {
        Throwable t = ex;
        while (t.getCause() != null) t = t.getCause();
        return t.getClass().getSimpleName() + ": " + t.getMessage();
    }
}

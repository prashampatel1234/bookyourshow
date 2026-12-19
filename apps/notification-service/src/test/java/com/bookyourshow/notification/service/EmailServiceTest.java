package com.bookyourshow.notification.service;

import com.bookyourshow.notification.dto.BookingCancelledEvent;
import com.bookyourshow.notification.support.EmailDeliveryException;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

import java.util.List;
import java.util.Map;
import java.util.Properties;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class EmailServiceTest {

    private final JavaMailSender mail = mock(JavaMailSender.class);
    private EmailService service;

    @BeforeEach
    void setUp() {
        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/");
        resolver.setSuffix(".html");
        resolver.setCharacterEncoding("UTF-8");
        SpringTemplateEngine engine = new SpringTemplateEngine();
        engine.setTemplateResolver(resolver);

        service = new EmailService(mail, engine);
        ReflectionTestUtils.setField(service, "fromEmail", "noreply@test.local");
        ReflectionTestUtils.setField(service, "fromName", "BookYourShow");
        ReflectionTestUtils.setField(service, "frontendUrl", "http://localhost:3000");
        when(mail.createMimeMessage()).thenAnswer(i -> new MimeMessage(Session.getInstance(new Properties())));
    }

    private BookingCancelledEvent cancelled() {
        BookingCancelledEvent e = new BookingCancelledEvent();
        e.setBookingId("BYS-ABC123");
        e.setUserEmail("a@test.local");
        e.setUserName("<b>Asha</b>");
        e.setMovieTitle("Wildwood");
        e.setSeats(List.of(Map.of("id", "B1", "tier", "Classic"), Map.of("id", "B2", "tier", "Classic")));
        e.setTotalAmount(562.5);
        e.setShowDate("2026-12-12T00:00:00.000Z");
        e.setShowTime("09:00 PM");
        e.setTheater("PVR INOX");
        e.setScreen("Screen 1");
        e.setCity("Ahmedabad");
        e.setPreviousStatus("CONFIRMED");
        e.setReason("Cancelled by user");
        e.setRefundId("rfnd_123");
        return e;
    }

    @Test
    void rendersTheCancellationEmailWithRefundAndEscapedNames() throws Exception {
        service.sendBookingCancellation(cancelled());

        ArgumentCaptor<MimeMessage> sent = ArgumentCaptor.forClass(MimeMessage.class);
        verify(mail).send(sent.capture());
        MimeMessage m = sent.getValue();
        assertThat(m.getSubject()).isEqualTo("Booking cancelled: Wildwood · BYS-ABC123");

        String body = htmlOf(m.getContent());
        assertThat(body).contains("rfnd_123", "562.50", "Sat, 12 Dec 2026", "B1 · Classic", "your booking has been cancelled");
        assertThat(body).contains("&lt;b&gt;Asha&lt;/b&gt;").doesNotContain("<b>Asha</b>");
    }

    @Test
    void latePaymentRefundKeepsItsOwnSubject() throws Exception {
        BookingCancelledEvent e = cancelled();
        e.setPreviousStatus("EXPIRED");
        service.sendBookingCancellation(e);

        ArgumentCaptor<MimeMessage> sent = ArgumentCaptor.forClass(MimeMessage.class);
        verify(mail).send(sent.capture());
        assertThat(sent.getValue().getSubject()).isEqualTo("Refund started: Wildwood · BYS-ABC123");
    }

    @Test
    void plainTextKeepsTheWordsAndLinks() {
        assertThat(EmailService.plainText("<html><head><title>x</title></head><body><h1>Wildwood &amp; Co</h1>\n <p>Hi <span>Asha</span>,</p>"
                + "<a style=\"c\" href=\"http://x.test/b\">Open ticket</a></body></html>"))
                .isEqualTo("Wildwood & Co\nHi Asha ,\nOpen ticket: http://x.test/b");
    }

    /** Depth-first search for the text/html part of a (multipart) message. */
    private static String htmlOf(Object content) throws Exception {
        if (content instanceof String s) return s;
        if (content instanceof jakarta.mail.Multipart mp) {
            for (int i = 0; i < mp.getCount(); i++) {
                String found = htmlOf(mp.getBodyPart(i).getContent());
                if (found != null && found.contains("<html")) return found;
            }
        }
        return null;
    }

    @Test
    void turnsSmtpErrorsIntoARetryableException() {
        doThrow(new MailSendException("connection refused")).when(mail).send(any(MimeMessage.class));
        assertThatThrownBy(() -> service.sendBookingCancellation(cancelled()))
                .isInstanceOf(EmailDeliveryException.class);
    }

    @Test
    void formatsShowDatesAmountsAndSeats() {
        assertThat(EmailService.formatShowDate("2026-12-11T00:00:00.000Z")).isEqualTo("Fri, 11 Dec 2026");
        assertThat(EmailService.formatShowDate("2026-12-11")).isEqualTo("Fri, 11 Dec 2026");
        assertThat(EmailService.formatRupees(390)).isEqualTo("390");
        assertThat(EmailService.formatRupees("1234.5")).isEqualTo("1,234.50");
        assertThat(EmailService.seatLabels(List.of(Map.of("id", "J4", "tier", "Recliner")))).containsExactly("J4 · Recliner");
        assertThat(EmailService.seatLabels("garbage")).isEmpty();
    }
}

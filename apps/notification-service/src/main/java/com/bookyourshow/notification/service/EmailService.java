package com.bookyourshow.notification.service;

import com.bookyourshow.notification.dto.BookingCancelledEvent;
import com.bookyourshow.notification.dto.BookingConfirmedEvent;
import com.bookyourshow.notification.dto.PasswordResetEvent;
import com.bookyourshow.notification.dto.UserSignupEvent;
import com.bookyourshow.notification.support.EmailDeliveryException;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.web.util.HtmlUtils;
import org.thymeleaf.TemplateEngine;
import org.thymeleaf.context.Context;

import java.io.UnsupportedEncodingException;
import java.math.BigDecimal;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Renders and sends the customer emails. Failures are thrown, never swallowed,
 * so the Kafka error handler can retry and finally dead-letter the event.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class EmailService {

    private static final DateTimeFormatter SHOW_DATE = DateTimeFormatter.ofPattern("EEE, d MMM yyyy", Locale.ENGLISH);

    private final JavaMailSender mailSender;
    private final TemplateEngine templateEngine;

    @Value("${app.mail.from}")
    private String fromEmail;

    @Value("${app.mail.from-name}")
    private String fromName;

    @Value("${app.frontend-url}")
    private String frontendUrl;

    public void sendBookingConfirmation(BookingConfirmedEvent e) {
        Context ctx = bookingContext(e);
        send(e.getUserEmail(), "Booking confirmed: " + e.getMovieTitle() + " · " + e.getBookingId(),
                templateEngine.process("booking-confirmed", ctx));
        log.info("Booking confirmation sent for {}", e.getBookingId());
    }

    public void sendBookingCancellation(BookingCancelledEvent e) {
        Context ctx = bookingContext(e);
        ctx.setVariable("reason", e.getReason());
        ctx.setVariable("refundId", e.getRefundId());
        boolean wasConfirmed = "CONFIRMED".equals(e.getPreviousStatus());
        ctx.setVariable("wasConfirmed", wasConfirmed);
        // "Refund started" only for a late payment that never became a ticket
        String subject = (wasConfirmed || e.getRefundId() == null ? "Booking cancelled: " : "Refund started: ")
                + e.getMovieTitle() + " · " + e.getBookingId();
        send(e.getUserEmail(), subject, templateEngine.process("booking-cancelled", ctx));
        log.info("Cancellation email sent for {} (refund {})", e.getBookingId(), e.getRefundId());
    }

    public void sendWelcomeEmail(UserSignupEvent e) {
        Context ctx = new Context();
        ctx.setVariable("name", e.getName());
        ctx.setVariable("email", e.getEmail());
        ctx.setVariable("frontendUrl", frontendUrl);
        send(e.getEmail(), "Welcome to BookYourShow", templateEngine.process("welcome", ctx));
        log.info("Welcome email sent for user {}", e.getUserId());
    }

    public void sendPasswordResetEmail(PasswordResetEvent e) {
        Context ctx = new Context();
        ctx.setVariable("email", e.getEmail());
        ctx.setVariable("name", e.getName());
        ctx.setVariable("resetLink",
                frontendUrl + "/auth/reset-password?token=" + URLEncoder.encode(e.getResetToken(), StandardCharsets.UTF_8));
        ctx.setVariable("frontendUrl", frontendUrl);
        send(e.getEmail(), "Reset your BookYourShow password", templateEngine.process("password-reset", ctx));
        // Never log the token or the link
        log.info("Password reset email sent for user {}", e.getUserId());
    }

    // ── helpers ──────────────────────────────────────────────────────────────
    private Context bookingContext(BookingConfirmedEvent e) {
        Context ctx = new Context();
        ctx.setVariable("userName", e.getUserName());
        ctx.setVariable("bookingId", e.getBookingId());
        ctx.setVariable("movieTitle", e.getMovieTitle());
        ctx.setVariable("showDate", formatShowDate(e.getShowDate()));
        ctx.setVariable("showTime", e.getShowTime());
        ctx.setVariable("screen", e.getScreen());
        ctx.setVariable("theater", e.getTheater());
        ctx.setVariable("city", e.getCity());
        ctx.setVariable("address", e.getAddress());
        ctx.setVariable("totalAmount", formatRupees(e.getTotalAmount()));
        ctx.setVariable("seats", seatLabels(e.getSeats()));
        ctx.setVariable("ticketUrl", frontendUrl + "/bookings/" + e.getBookingId());
        ctx.setVariable("frontendUrl", frontendUrl);
        return ctx;
    }

    /** "2026-12-11T00:00:00.000Z" (the IST calendar day stored at UTC midnight) → "Fri, 11 Dec 2026" */
    static String formatShowDate(String iso) {
        if (iso == null) return "";
        try {
            return SHOW_DATE.format(Instant.parse(iso).atZone(ZoneOffset.UTC).toLocalDate());
        } catch (DateTimeParseException notInstant) {
            try {
                return SHOW_DATE.format(LocalDate.parse(iso.substring(0, Math.min(10, iso.length()))));
            } catch (DateTimeParseException ignored) {
                return iso;
            }
        }
    }

    /** 562.5 → "562.50", 390 → "390" (Indian digit grouping) */
    static String formatRupees(Object amount) {
        if (amount == null) return "0";
        BigDecimal v = new BigDecimal(amount.toString());
        NumberFormat f = NumberFormat.getNumberInstance(Locale.forLanguageTag("en-IN"));
        boolean whole = v.stripTrailingZeros().scale() <= 0;
        f.setMinimumFractionDigits(whole ? 0 : 2);
        f.setMaximumFractionDigits(whole ? 0 : 2);
        return f.format(v);
    }

    /** [{id: "B1", tier: "Classic"}, …] → ["B1 · Classic", …] */
    static List<String> seatLabels(Object seats) {
        List<String> out = new ArrayList<>();
        if (seats instanceof List<?> list) {
            for (Object s : list) {
                if (s instanceof Map<?, ?> m && m.get("id") != null) {
                    out.add(m.get("id") + (m.get("tier") != null ? " · " + m.get("tier") : ""));
                }
            }
        }
        return out;
    }

    /** Plain-text alternative of our own templates: readable lines, links kept. */
    static String plainText(String html) {
        String text = html.replaceAll("(?s)<head>.*?</head>", "")
                .replaceAll("\\s+", " ")
                .replaceAll("<a [^>]*href=\"([^\"]*)\"[^>]*>(.*?)</a>", "$2: $1")
                .replaceAll("</td>|</span>", " ")
                .replaceAll("<br/?>|</(p|h1|tr)>", "\n")
                .replaceAll("<[^>]+>", "");
        return HtmlUtils.htmlUnescape(text).replaceAll("[ \\t]+", " ").replaceAll(" ?\n[ \n]*", "\n").strip();
    }

    private void send(String to, String subject, String html) {
        try {
            MimeMessage message = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setFrom(fromEmail, fromName);
            helper.setTo(to);
            helper.setSubject(subject);
            helper.setText(plainText(html), html); // HTML-only mail is more likely to be marked as spam
            mailSender.send(message);
        } catch (MessagingException | UnsupportedEncodingException | MailException ex) {
            throw new EmailDeliveryException("Could not send \"" + subject + "\"", ex);
        }
    }
}

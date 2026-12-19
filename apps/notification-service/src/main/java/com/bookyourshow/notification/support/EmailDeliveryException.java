package com.bookyourshow.notification.support;

/** Sending failed for a reason that may go away (SMTP down, timeout). Retried, then dead-lettered. */
public class EmailDeliveryException extends RuntimeException {
    public EmailDeliveryException(String message, Throwable cause) {
        super(message, cause);
    }
}

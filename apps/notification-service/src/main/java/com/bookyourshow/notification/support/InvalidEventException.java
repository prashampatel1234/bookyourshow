package com.bookyourshow.notification.support;

/** The event can never be processed (bad payload). Sent straight to the DLT, never retried. */
public class InvalidEventException extends RuntimeException {
    public InvalidEventException(String message) {
        super(message);
    }
}

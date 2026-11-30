package com.racetracker.service;

public interface TicketPaymentCallbackHandler {

    /**
     * Applies a payment provider status to the ticket order with this provider reference.
     * Returns false when no ticket order uses the reference.
     */
    boolean handleProviderReference(String provider, String providerReference);
}

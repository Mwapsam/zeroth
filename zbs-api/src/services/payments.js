/**
 * Pluggable payment provider layer.
 * Switch providers by setting PAYMENT_PROVIDER in .env:
 *   mock | airtel | mtn | zamtel | flutterwave | stripe
 * Each real provider must implement: initiate(payload) -> { providerRef, status }
 *                                    verify(providerRef) -> 'success' | 'failed' | 'pending'
 */
const cfg = require('../config');
const { ref } = require('../utils');

const mock = {
  async initiate(payload) {
    // In development, mobile money & card payments auto-succeed immediately.
    return { providerRef: ref('MOCK'), status: 'success' };
  },
  async verify() { return 'success'; },
};

// ---- Real provider stubs (implement when you have credentials) -------------
const providers = {
  mock,
  airtel: {
    async initiate() { throw new Error('Airtel Money integration not configured'); },
    async verify() { return 'pending'; },
  },
  mtn: {
    async initiate() { throw new Error('MTN MoMo integration not configured'); },
    async verify() { return 'pending'; },
  },
  zamtel: {
    async initiate() { throw new Error('Zamtel integration not configured'); },
    async verify() { return 'pending'; },
  },
  flutterwave: {
    async initiate() { throw new Error('Flutterwave integration not configured'); },
    async verify() { return 'pending'; },
  },
  stripe: {
    async initiate() { throw new Error('Stripe integration not configured'); },
    async verify() { return 'pending'; },
  },
};

const provider = () => providers[cfg.paymentProvider] || mock;

module.exports = {
  initiate: payload => provider().initiate(payload),
  verify: providerRef => provider().verify(providerRef),
};
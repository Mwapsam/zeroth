/*
 * Payment provider adapter.
 *
 * Only the "manual" provider is implemented: money-in and money-out are
 * recorded as PENDING and an admin confirms them after checking the real
 * mobile-money / bank statement. To add MTN MoMo, Airtel Money, etc., implement
 * the same three functions and register the adapter in PROVIDERS. The rest of
 * the API (wallet routes, payments controller) does not need to change.
 *
 *   initiateCollection({ amount, currency, reference, user, method })
 *     -> { status: 'pending' | 'completed', providerRef?, instructions? }
 *   initiatePayout({ amount, currency, reference, user, destination })
 *     -> { status: 'pending' | 'completed', providerRef? }
 *   verifyWebhook(req)
 *     -> { reference, status: 'completed' | 'failed', providerRef } | throws
 */

const manual = {
  name: 'manual',
  async initiateCollection({ amount, currency, reference }) {
    return {
      status: 'pending',
      instructions:
        `Send ${currency} ${amount} and quote reference ${reference}. ` +
        'Your wallet is credited once the payment is confirmed by our team.'
    };
  },
  async initiatePayout() {
    return { status: 'pending' };
  },
  async verifyWebhook() {
    const err = new Error('Webhooks are not supported by the manual provider');
    err.status = 501;
    throw err;
  }
};

const PROVIDERS = { manual };

function getProvider(name) {
  const key = (name || process.env.PAYMENT_PROVIDER || 'manual').toLowerCase();
  return PROVIDERS[key] || manual;
}

module.exports = { getProvider, PROVIDERS };

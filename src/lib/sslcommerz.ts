import { env } from '../config/env.js';
import { AppError } from './app-error.js';

const BASE_URL = 'https://sandbox.sslcommerz.com';

const CALLBACK_URL = new URL('/api/v1/payments', env.BACKEND_URL).href;

interface SSLPaymentInput {
  transactionId: string;
  amountMinor: number;
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  postcode: string;
  productName: string;
}

interface SSLResponse {
  status?: string;
  GatewayPageURL?: string;
  sessionkey?: string;
  failedreason?: string;

  tran_id?: string;
  val_id?: string;
  bank_tran_id?: string;

  amount?: string | number;
  currency?: string;

  risk_level?: string | number;
  risk_title?: string;
}

const credentials = {
  store_id: env.SSLCOMMERZ_STORE_ID,
  store_passwd: env.SSLCOMMERZ_STORE_PASSWORD,
};

const gatewayRequest = async (
  endpoint: string,
  params: Record<string, string>,
  method: 'GET' | 'POST',
): Promise<SSLResponse> => {
  const body = new URLSearchParams({
    ...credentials,
    ...params,
  });

  const url =
    method === 'GET' ? `${BASE_URL}${endpoint}?${body.toString()}` : `${BASE_URL}${endpoint}`;

  try {
    const response = await fetch(url, {
      method,
      ...(method === 'POST' ? { body } : {}),
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
    });

    if (!response.ok) {
      throw new Error('Gateway error');
    }

    const result = await response.json();

    if (!result || typeof result !== 'object') {
      throw new Error('Invalid gateway response');
    }

    return result as SSLResponse;
  } catch {
    throw new AppError(
      502,
      'Payment gateway is unavailable. Check payment status before retrying.',
    );
  }
};

export const initializeSSLPayment = async (data: SSLPaymentInput) => {
  return gatewayRequest(
    '/gwprocess/v4/api.php',
    {
      total_amount: (data.amountMinor / 100).toFixed(2),
      currency: 'BDT',
      tran_id: data.transactionId,

      success_url: `${CALLBACK_URL}/success`,
      fail_url: `${CALLBACK_URL}/fail`,
      cancel_url: `${CALLBACK_URL}/cancel`,
      ipn_url: `${CALLBACK_URL}/ipn`,

      shipping_method: 'NO',

      product_name: data.productName,
      product_category: 'Sports',
      product_profile: 'non-physical-goods',

      cus_name: data.name,
      cus_email: data.email,
      cus_phone: data.phone,
      cus_add1: data.address,
      cus_city: data.city,
      cus_postcode: data.postcode,
      cus_country: 'Bangladesh',
    },
    'POST',
  );
};

const validateSSLPayment = async (validationId: string) => {
  return gatewayRequest(
    '/validator/api/validationserverAPI.php',
    {
      val_id: validationId,
      format: 'json',
    },
    'GET',
  );
};

const querySSLPayment = async (sessionKey: string) => {
  return gatewayRequest(
    '/validator/api/merchantTransIDvalidationAPI.php',
    {
      sessionkey: sessionKey,
      format: 'json',
    },
    'GET',
  );
};

export const isValidGatewayUrl = (value?: string | null): value is string => {
  if (!value) return false;

  try {
    const url = new URL(value);

    return url.origin === BASE_URL && !url.username && !url.password;
  } catch {
    return false;
  }
};

const parseAmountMinor = (amount: string | number | undefined): number => {
  const value = String(amount);

  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value)) {
    return -1;
  }

  const [whole, fraction = ''] = value.split('.');

  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
};

export async function verifySSLPayment(
  attempt: {
    id: string;
    sessionKey: string | null;
    payment: { currency: string; amountMinor: number };
  },
  valId?: string,
) {
  const transactionId = attempt.id;
  if (!valId && attempt.sessionKey) {
    const session = await querySSLPayment(attempt.sessionKey);

    if (
      session.tran_id !== transactionId ||
      session.currency !== attempt.payment.currency ||
      parseAmountMinor(session.amount) !== attempt.payment.amountMinor
    ) {
      throw new AppError(409, 'Unable to confirm gateway session.');
    }

    if (session.status === 'FAILED' || session.status === 'CANCELLED') {
      return { status: session.status } as const;
    }

    valId = session.val_id;
  }

  if (!valId) {
    throw new AppError(409, 'Payment confirmation is still pending.');
  }

  const validation = await validateSSLPayment(valId);

  if (validation.status !== 'VALID' && validation.status !== 'VALIDATED') {
    throw new AppError(409, 'Payment validation failed.');
  }

  if (validation.tran_id !== transactionId) {
    throw new AppError(400, 'Transaction ID mismatch.');
  }

  if (validation.val_id !== valId) {
    throw new AppError(400, 'Validation ID mismatch.');
  }

  if (validation.currency !== 'BDT' || validation.currency !== attempt.payment.currency) {
    throw new AppError(400, 'Payment currency mismatch.');
  }

  const amountMinor = parseAmountMinor(validation.amount);
  if (amountMinor !== attempt.payment.amountMinor) {
    throw new AppError(400, 'Payment amount mismatch.');
  }

  if (typeof validation.bank_tran_id !== 'string' || !validation.bank_tran_id.trim()) {
    throw new AppError(400, 'Invalid bank transaction reference.');
  }

  return {
    status: 'VERIFIED',
    amountMinor,
    currency: validation.currency,
    bankTranId: validation.bank_tran_id,
    risky: validation.risk_level !== '0' && validation.risk_level !== 0,
  } as const;
}

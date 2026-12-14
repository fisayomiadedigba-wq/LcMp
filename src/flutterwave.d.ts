export interface FlutterwaveCustomer {
  email: string;
  phone_number?: string;
  name?: string;
}

export interface FlutterwaveCustomizations {
  title?: string;
  description?: string;
  logo?: string;
}

export interface FlutterwaveCallbackResponse {
  amount?: number;
  currency?: string;
  customer?: FlutterwaveCustomer;
  flw_ref?: string;
  status?: string;
  transaction_id?: number;
  tx_ref?: string;
  [key: string]: unknown;
}

export interface FlutterwaveOptions {
  public_key: string;
  tx_ref: string;
  amount: number;
  currency?: string;
  payment_options?: string;
  customer: FlutterwaveCustomer;
  customizations?: FlutterwaveCustomizations;
  callback?: (response: FlutterwaveCallbackResponse) => void | Promise<void>;
  onclose?: (incomplete?: boolean) => void;
}

declare global {
  interface Window {
    FlutterwaveCheckout?: (options: FlutterwaveOptions) => {
      close?: () => void;
    } | void;
  }
}

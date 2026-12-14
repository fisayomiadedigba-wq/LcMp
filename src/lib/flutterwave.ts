import type { FlutterwaveOptions } from "../flutterwave";

/**
 * Loads the Flutterwave Checkout script dynamically if not yet available,
 * and launches the Flutterwave inline payment modal.
 */
export async function payWithFlutterwave(options: FlutterwaveOptions): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("Flutterwave checkout is only supported in browser environments.");
  }

  if (typeof window.FlutterwaveCheckout !== "function") {
    await new Promise<void>((resolve, reject) => {
      const existing = document.querySelector(
        'script[src="https://checkout.flutterwave.com/v3.js"]'
      ) as HTMLScriptElement | null;

      if (existing) {
        if (typeof window.FlutterwaveCheckout === "function") {
          resolve();
          return;
        }
        existing.addEventListener("load", () => resolve(), { once: true });
        existing.addEventListener(
          "error",
          () => reject(new Error("Failed to load Flutterwave checkout script")),
          { once: true }
        );
        return;
      }

      const script = document.createElement("script");
      script.src = "https://checkout.flutterwave.com/v3.js";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load Flutterwave checkout script"));
      document.head.appendChild(script);
    });
  }

  if (typeof window.FlutterwaveCheckout !== "function") {
    throw new Error("Flutterwave Checkout could not be loaded. Please check your internet connection.");
  }

  window.FlutterwaveCheckout({
    ...options,
    currency: options.currency || "NGN",
    payment_options: options.payment_options || "card,banktransfer,ussd",
  });
}

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import dotenv from "dotenv";

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const PIN_STORE_PATH = "/tmp/smp-escrow-pins.json";

type PinEntry = {
  orderId: string;
  pinHash: string;
  pin: string;
  customerUid: string;
  sellerId: string;
  verified: boolean;
  createdAt: number;
};

function loadPinStore(): Map<string, PinEntry> {
  try {
    if (fs.existsSync(PIN_STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(PIN_STORE_PATH, "utf-8")) as Record<string, PinEntry>;
      return new Map(Object.entries(raw));
    }
  } catch (error) {
    console.warn("Could not load escrow pin store:", error);
  }
  return new Map();
}

function savePinStore(store: Map<string, PinEntry>) {
  try {
    const obj = Object.fromEntries(store.entries());
    fs.writeFileSync(PIN_STORE_PATH, JSON.stringify(obj), "utf-8");
  } catch (error) {
    console.warn("Could not persist escrow pin store:", error);
  }
}

function hashPin(orderId: string, pin: string): string {
  return crypto.createHash("sha256").update(`${orderId}:${pin}`).digest("hex");
}

const pinStore = loadPinStore();

async function startServer() {
  const app = express();
  app.use(express.json());

  app.post("/api/escrow/pin", (req, res) => {
    const { orderId, pin, customerUid, sellerId } = req.body ?? {};
    if (!orderId || !pin || !customerUid || !sellerId) {
      return res.status(400).json({ error: "Missing orderId, pin, customerUid, or sellerId" });
    }
    const cleanPin = String(pin).trim();
    if (!/^\d{4}$/.test(cleanPin)) {
      return res.status(400).json({ error: "PIN must be 4 digits" });
    }
    pinStore.set(String(orderId), {
      orderId: String(orderId),
      pinHash: hashPin(String(orderId), cleanPin),
      pin: cleanPin,
      customerUid: String(customerUid),
      sellerId: String(sellerId),
      verified: false,
      createdAt: Date.now(),
    });
    savePinStore(pinStore);
    return res.json({ ok: true, orderId: String(orderId) });
  });

  app.get("/api/escrow/pin/:orderId", (req, res) => {
    const orderId = String(req.params.orderId || "");
    const customerUid = String(req.query.customerUid || "");
    const entry = pinStore.get(orderId);
    if (!entry) {
      return res.status(404).json({ error: "Escrow PIN not found" });
    }
    if (!customerUid || entry.customerUid !== customerUid) {
      return res.status(403).json({ error: "Forbidden: only the buyer can view the delivery PIN" });
    }
    return res.json({ orderId, pin: entry.pin, verified: entry.verified });
  });

  app.post("/api/escrow/verify", (req, res) => {
    const { orderId, pin } = req.body ?? {};
    if (!orderId || !pin) {
      return res.status(400).json({ valid: false, error: "Order ID and 4-digit PIN are required" });
    }
    const entry = pinStore.get(String(orderId));
    if (!entry) {
      return res.status(404).json({ valid: false, error: "Escrow record not found for this order" });
    }
    const candidateHash = hashPin(String(orderId), String(pin).trim());
    if (entry.pinHash !== candidateHash) {
      return res.status(400).json({ valid: false, error: "Invalid delivery PIN. Please confirm with the buyer." });
    }
    entry.verified = true;
    pinStore.set(entry.orderId, entry);
    savePinStore(pinStore);
    return res.json({ valid: true, orderId: entry.orderId });
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SMp server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();

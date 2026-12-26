import { promises as fs } from "fs";
import path from "path";
import { redis, isRedisConfigured } from "@/lib/redis";

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "coupons.json");
const SNAKE_ORDER_PREFIX = "coupon:snake-order:";

/** @type {Promise<void>} */
let fileQueue = Promise.resolve();

function couponKey(code) {
  return `coupon:${String(code || "").trim().toUpperCase()}`;
}

function snakeOrderKey(orderNumber) {
  return `${SNAKE_ORDER_PREFIX}${String(orderNumber || "").trim()}`;
}

function ttlSeconds(expiresAt) {
  const exp = Number(expiresAt) || 0;
  if (!Number.isFinite(exp) || exp <= Date.now()) return 60 * 60 * 24 * 30;
  return Math.max(60, Math.ceil((exp - Date.now()) / 1000));
}

function emptyFile() {
  return { coupons: {}, snakeOrders: {} };
}

function withFile(task) {
  const run = fileQueue.then(task, task);
  fileQueue = run.then(
    () => {},
    () => {}
  );
  return run;
}

async function readFileStore() {
  try {
    const raw = JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
    const coupons =
      raw?.coupons && typeof raw.coupons === "object" ? raw.coupons : {};
    const snakeOrders =
      raw?.snakeOrders && typeof raw.snakeOrders === "object"
        ? raw.snakeOrders
        : {};
    return { coupons, snakeOrders };
  } catch {
    return emptyFile();
  }
}

async function writeFileStore(data) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

function useRedis() {
  return Boolean(isRedisConfigured() && redis);
}

/**
 * @param {string} code
 */
export async function readCouponByCode(code) {
  const upper = String(code || "").trim().toUpperCase();
  if (!upper) return null;
  if (useRedis()) {
    try {
      const coupon = await redis.get(couponKey(upper));
      return coupon && typeof coupon === "object" ? coupon : null;
    } catch {
      return null;
    }
  }
  const store = await readFileStore();
  const coupon = store.coupons[upper];
  return coupon && typeof coupon === "object" ? coupon : null;
}

/**
 * @param {object} coupon
 */
export async function writeCoupon(coupon) {
  const code = String(coupon?.code || "").trim().toUpperCase();
  if (!code) return false;
  const next = { ...coupon, code };
  if (useRedis()) {
    await redis.set(couponKey(code), next, { ex: ttlSeconds(next.expiresAt) });
    return true;
  }
  await withFile(async () => {
    const store = await readFileStore();
    store.coupons[code] = next;
    await writeFileStore(store);
  });
  return true;
}

/**
 * @param {string | number} orderNumber
 */
export async function readSnakePrizeCode(orderNumber) {
  const on = String(orderNumber || "").trim();
  if (!on) return "";
  if (useRedis()) {
    try {
      const raw = await redis.get(snakeOrderKey(on));
      return String(raw || "").trim().toUpperCase();
    } catch {
      return "";
    }
  }
  const store = await readFileStore();
  return String(store.snakeOrders[on] || "").trim().toUpperCase();
}

/**
 * @param {string | number} orderNumber
 * @param {string} code
 * @param {number} expiresAt
 */
export async function writeSnakePrizeCode(orderNumber, code, expiresAt) {
  const on = String(orderNumber || "").trim();
  const upper = String(code || "").trim().toUpperCase();
  if (!on || !upper) return false;
  if (useRedis()) {
    await redis.set(snakeOrderKey(on), upper, { ex: ttlSeconds(expiresAt) });
    return true;
  }
  await withFile(async () => {
    const store = await readFileStore();
    store.snakeOrders[on] = upper;
    await writeFileStore(store);
  });
  return true;
}

import { useEffect, useRef } from "react";
import { useRouter } from "next/router";
import "@/styles/globals.css";
import { CartProvider, useCart } from "@/hooks/useCart";
import {
  isRestorableCustomerOrderPath,
  readLastCustomerPath,
  readPendingOrderRaw,
  writeLastCustomerPath,
} from "@/utils/customerOrderPersist";
import { MealWizardProvider } from "@/contexts/MealWizardContext";
import { LocaleProvider } from "@/contexts/LocaleContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { MenuCatalogProvider } from "@/contexts/MenuCatalogContext";
import { InventoryProvider } from "@/contexts/InventoryContext";
import { OrderingHoursProvider } from "@/contexts/OrderingHoursContext";
import { isStandalonePwaDisplay } from "@/utils/pwaDisplay";
import { markPwaJustInstalled } from "@/utils/pwaNotificationPrompt";
import { isCustomerPushRegisterLocked } from "@/utils/customerPushClient";
import PwaNotificationPrompt from "@/components/PwaNotificationPrompt";

const SITE_VISIT_STORAGE_KEY = "bh_site_visit_v1";
const PWA_INSTALL_REPORTED_KEY = "bh_pwa_install_reported_v1";

/** מחזיר לקוח למסך התשלום אם האפליקציה נפתחה מחדש באמצע הזמנה */
function CustomerOrderResume() {
  const router = useRouter();
  const { items, hydrated } = useCart();
  const didResumeRef = useRef(false);

  useEffect(() => {
    if (!router.isReady || !hydrated) return;
    if (!didResumeRef.current) {
      didResumeRef.current = true;
      const lastPath = readLastCustomerPath();
      const hasPending = Boolean(readPendingOrderRaw());
      if (
        router.pathname === "/" &&
        isRestorableCustomerOrderPath(lastPath) &&
        (items.length || hasPending)
      ) {
        void router.replace(lastPath);
        return;
      }
    }
    writeLastCustomerPath(router.asPath || router.pathname);
  }, [
    router,
    router.isReady,
    router.asPath,
    router.pathname,
    hydrated,
    items.length,
  ]);

  return null;
}

function jerusalemDayKeyClient() {
  return new Date().toLocaleDateString("en-CA", {
    timeZone: "Asia/Jerusalem",
  });
}

export default function App({ Component, pageProps }) {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  /** ספירת ביקור יומית אחת למכשיר (אתר או אפליקציה מותקנת) — לדשבורד מנהל */
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const today = jerusalemDayKeyClient();
      if (window.localStorage.getItem(SITE_VISIT_STORAGE_KEY) === today) return;
      const channel = isStandalonePwaDisplay() ? "pwa" : "web";
      fetch("/api/site-visits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel }),
      })
        .then((r) => r.json().catch(() => ({})))
        .then((d) => {
          if (
            d?.ok &&
            (d.recorded === true ||
              d?.error === "redis_not_configured")
          ) {
            window.localStorage.setItem(SITE_VISIT_STORAGE_KEY, today);
          }
        })
        .catch(() => {});
    } catch {
      /* ignore */
    }
  }, []);

  /** ספירת התקנות PWA מצטברת — פעם אחת למכשיר (אירוע appinstalled או פתיחה ראשונה במצב standalone, ל‑iOS) */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reportOnce = () => {
      try {
        if (window.localStorage.getItem(PWA_INSTALL_REPORTED_KEY)) return;
        fetch("/api/pwa-installs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        })
          .then((r) => r.json().catch(() => ({})))
          .then((d) => {
            if (d?.ok && d?.recorded === true) {
              window.localStorage.setItem(PWA_INSTALL_REPORTED_KEY, "1");
              if (isStandalonePwaDisplay()) {
                markPwaJustInstalled();
                try {
                  window.dispatchEvent(new CustomEvent("bh-pwa-installed"));
                } catch {
                  /* ignore */
                }
              }
            }
          })
          .catch(() => {});
      } catch {
        /* ignore */
      }
    };
    const onInstalled = () => {
      reportOnce();
      markPwaJustInstalled();
      try {
        window.dispatchEvent(new CustomEvent("bh-pwa-installed"));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener("appinstalled", onInstalled);
    if (isStandalonePwaDisplay()) {
      reportOnce();
    }
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);

  /** PWA: סנכרון Push שקט אם כבר יש הרשאה (בקשת הרשאה — דרך PwaNotificationPrompt) */
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!isStandalonePwaDisplay()) return;
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") {
      return;
    }

    let cancelled = false;
    navigator.serviceWorker.ready
      .then(() => {
        if (cancelled) return;
        return import("@/utils/customerPushClient");
      })
      .then((mod) => {
        if (!cancelled && mod) void mod.syncPwaCustomerPushIfGranted();
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  /** PWA מהמסך הבית: רענון כשחוזרים לחזית כדי לטעון גרסה/נתונים עדכניים */
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!isStandalonePwaDisplay()) return;

    let sawHidden = false;
    /** @type {string | null} */
    let permissionWhenHidden = null;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        sawHidden = true;
        permissionWhenHidden =
          typeof Notification !== "undefined"
            ? Notification.permission
            : null;
        return;
      }
      if (document.visibilityState !== "visible" || !sawHidden) return;

      // אל תרענן באמצע «אפשר התראות» — הרענון קטע את הרישום ואת חלון ההרשאה
      if (isCustomerPushRegisterLocked()) {
        sawHidden = false;
        return;
      }
      if (
        permissionWhenHidden === "default" &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted"
      ) {
        sawHidden = false;
        permissionWhenHidden = null;
        return;
      }

      window.location.reload();
    };

    const onPageShow = (e) => {
      if (!e.persisted) return;
      if (isCustomerPushRegisterLocked()) return;
      window.location.reload();
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  return (
    <ThemeProvider>
      <LocaleProvider>
        <OrderingHoursProvider>
          <CartProvider>
            <CustomerOrderResume />
            <MenuCatalogProvider>
              <InventoryProvider>
                <MealWizardProvider>
                  <PwaNotificationPrompt />
                  <Component {...pageProps} />
                </MealWizardProvider>
              </InventoryProvider>
            </MenuCatalogProvider>
          </CartProvider>
        </OrderingHoursProvider>
      </LocaleProvider>
    </ThemeProvider>
  );
}


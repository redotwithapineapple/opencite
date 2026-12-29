"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { subscribeToasts, type ToastMessage } from "@/lib/toast";

export default function ToastHost() {
  const [items, setItems] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const timers = new Map<number, number>();
    const unsubscribe = subscribeToasts((entry) => {
      setItems((prev) => [...prev.slice(-3), entry]);
      const timer = window.setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== entry.id));
        timers.delete(entry.id);
      }, 3800);
      timers.set(entry.id, timer);
    });
    return () => {
      unsubscribe();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  return (
    <div className="toast-host" aria-live="polite" aria-atomic="false">
      {items.map((item) => (
        <div key={item.id} className={`toast toast-${item.tone}`} role="status">
          <span className="toast-icon" aria-hidden="true">
            {item.tone === "success" ? (
              <CheckCircle2 size={16} />
            ) : item.tone === "error" ? (
              <AlertCircle size={16} />
            ) : (
              <Info size={16} />
            )}
          </span>
          <span>{item.message}</span>
        </div>
      ))}
    </div>
  );
}

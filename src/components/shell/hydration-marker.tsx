"use client";

import { useEffect } from "react";

/**
 * Marks the page once React has hydrated the root (`<html data-hydrated="1">`), for the end-to-end
 * tests to wait for it before a click (#1526, e2e/fixtures.ts). Nothing visible.
 */
export function HydrationMarker() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = "1";
  }, []);
  return null;
}

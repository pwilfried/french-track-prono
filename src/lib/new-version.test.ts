import { UnrecognizedActionError } from "next/dist/client/components/unrecognized-action-error";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { noticeNewVersion, onNewVersion } from "./new-version";
import { reportError } from "./report-error";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));

/** What Next.js throws in the browser when the server does not know the Server Action. */
const unknownAction = () =>
  new UnrecognizedActionError("Server Action was not found on the server");

describe("a page left open during a release (#2652)", () => {
  beforeEach(() => vi.stubGlobal("window", new EventTarget()));
  afterEach(() => vi.unstubAllGlobals());

  const listen = () => {
    const listener = vi.fn();
    return { listener, stop: onNewVersion(listener) };
  };

  it("tells the page when the server does not know the action", () => {
    const { listener } = listen();
    noticeNewVersion(unknownAction());
    expect(listener).toHaveBeenCalledOnce();
  });

  it("stays quiet for any other error", () => {
    const { listener } = listen();
    noticeNewVersion(new Error("Failed to fetch"));
    expect(listener).not.toHaveBeenCalled();
  });

  it("tells the page when a catch block reports the error", () => {
    const { listener } = listen();
    reportError(unknownAction(), "admin-list");
    expect(listener).toHaveBeenCalledOnce();
  });

  it("tells the page when nothing caught the rejected action", () => {
    const { listener } = listen();
    const rejected = (reason: unknown) =>
      window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason }));
    rejected(new Error("boom"));
    expect(listener).not.toHaveBeenCalled();
    rejected(unknownAction());
    expect(listener).toHaveBeenCalledOnce();
  });

  it("stops telling once the listener is gone", () => {
    const { listener, stop } = listen();
    stop();
    noticeNewVersion(unknownAction());
    window.dispatchEvent(
      Object.assign(new Event("unhandledrejection"), { reason: unknownAction() }),
    );
    expect(listener).not.toHaveBeenCalled();
  });
});

import { describe, expect, it } from "vitest";

import { cancellationOf } from "./event-cancellation";

describe("the reason of a cancellation", () => {
  it("keeps a ready reason without any text", () => {
    expect(cancellationOf("weather", "typed before")).toEqual({ reason: "weather", note: null });
  });

  it("takes another reason with its text, trimmed", () => {
    expect(cancellationOf("other", "  Piste inondée ")).toEqual({
      reason: "other",
      note: "Piste inondée",
    });
  });

  it("refuses no reason, an unknown one, another one without text or over 80 characters", () => {
    expect(cancellationOf("", "")).toBeNull();
    expect(cancellationOf("boredom", "")).toBeNull();
    expect(cancellationOf("other", "   ")).toBeNull();
    expect(cancellationOf("other", "a".repeat(81))).toBeNull();
    expect(cancellationOf("other", "a".repeat(80))).not.toBeNull();
  });
});

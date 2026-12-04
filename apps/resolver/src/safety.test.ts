import { describe, expect, it } from "vitest";
import { mapSafety } from "./safety";

// Shapes below are real /tokens/{address}/info responses seen on 2026-12-04.
const bonk = { mint_authority: "no", freeze_authority: "no", is_honeypot: "unknown" };
const usdc = { mint_authority: "yes", freeze_authority: "yes", is_honeypot: "unknown" };
const unknownAuthorities = { mint_authority: null, freeze_authority: null, is_honeypot: "unknown" };
const graduatedPump = {
  ...bonk,
  launchpad_details: {
    graduation_percentage: 100,
    completed: true,
    completed_at: "2026-12-03T17:37:11.000Z",
  },
};
const bondingPump = {
  ...bonk,
  launchpad_details: { graduation_percentage: 0.27, completed: false, completed_at: null },
};

describe("mapSafety", () => {
  it("reads 'no' as no authority and 'yes' as an authority", () => {
    expect(mapSafety(bonk)).toMatchObject({ mintAuthority: "none", freezeAuthority: "none" });
    expect(mapSafety(usdc)).toMatchObject({ mintAuthority: "present", freezeAuthority: "present" });
  });

  it("treats an address as a live authority", () => {
    const m = mapSafety({
      ...bonk,
      mint_authority: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin",
    });
    expect(m.mintAuthority).toBe("present");
  });

  it("treats null or a missing authority field as absent, never as none", () => {
    expect(mapSafety(unknownAuthorities)).toMatchObject({
      mintAuthority: "absent",
      freezeAuthority: "absent",
    });
    expect(mapSafety({ is_honeypot: "unknown" } as never)).toMatchObject({
      mintAuthority: "absent",
      freezeAuthority: "absent",
    });
  });

  it("maps is_honeypot: false is clean, 'unknown' is unknown, true is flagged, missing is absent", () => {
    expect(mapSafety({ ...bonk, is_honeypot: false }).honeypot).toBe("clean");
    expect(mapSafety({ ...bonk, is_honeypot: "false" }).honeypot).toBe("clean");
    expect(mapSafety(bonk).honeypot).toBe("unknown");
    expect(mapSafety({ ...bonk, is_honeypot: true }).honeypot).toBe("flagged");
    expect(mapSafety({ ...bonk, is_honeypot: "true" }).honeypot).toBe("flagged");
    expect(mapSafety({ ...bonk, is_honeypot: null }).honeypot).toBe("absent");
    expect(mapSafety({ mint_authority: "no", freeze_authority: "no" } as never).honeypot).toBe(
      "absent",
    );
  });

  it("maps launchpad_details: completed true is graduated, completed false is on the curve", () => {
    expect(mapSafety(graduatedPump).launchpad).toBe("graduated");
    expect(mapSafety(bondingPump).launchpad).toBe("on_curve");
    expect(
      mapSafety({ ...bonk, launchpad_details: { completed: null, graduation_percentage: null } })
        .launchpad,
    ).toBe("on_curve");
  });

  it("maps a token with no launchpad_details to not_launchpad", () => {
    expect(mapSafety(bonk).launchpad).toBe("not_launchpad");
  });
});

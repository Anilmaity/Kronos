import { MISMATCH, validatePasswordForm } from "../validate";

describe("validatePasswordForm", () => {
  it("requires every field, with the web's labels", () => {
    expect(validatePasswordForm({ currentPassword: "", newPassword1: "a", newPassword2: "" })).toEqual({
      ok: false,
      fieldErrors: { currentPassword: "Current Password is required", newPassword2: "Re-Enter New Password is required" },
    });
  });

  it("checks the match only once all fields are filled", () => {
    expect(validatePasswordForm({ currentPassword: "old", newPassword1: "a", newPassword2: "b" })).toEqual({ ok: false, mismatch: MISMATCH });
    expect(validatePasswordForm({ currentPassword: "old", newPassword1: "a", newPassword2: "" })).toMatchObject({ ok: false, fieldErrors: {} });
  });

  it("accepts a valid form (whitespace counts as filled, like react-hook-form required)", () => {
    expect(validatePasswordForm({ currentPassword: " ", newPassword1: "n", newPassword2: "n" })).toEqual({ ok: true });
  });
});

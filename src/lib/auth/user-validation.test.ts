import { describe, expect, it } from "vitest";

import { parseNewUser, parsePasswordChange, parsePasswordReset, parseUserUpdate } from "./user-validation";

const good = { username: "ravi.k", name: "  Ravi   Kumar ", access_1: "staff", password: "shop counter 42", confirm: "shop counter 42" };

describe("parseNewUser", () => {
  it("accepts a valid user and tidies the name", () => {
    expect(parseNewUser(good, [1])).toEqual({
      value: { username: "ravi.k", name: "Ravi Kumar", access: [{ orgId: 1, role: "staff" }], password: "shop counter 42" },
    });
  });

  it("rejects bad usernames", () => {
    for (const username of ["ab", "has space", "x".repeat(51), "émile", ""]) {
      expect(parseNewUser({ ...good, username }, [1]).error).toMatch(/Username/);
    }
  });

  it("needs a name and a known role", () => {
    expect(parseNewUser({ ...good, name: "  " }, [1]).error).toMatch(/name/);
    expect(parseNewUser({ ...good, access_1: "admin" }, [1]).error).toMatch(/no access, staff or owner/);
    expect(parseNewUser({ ...good, access_1: "none" }, [1]).error).toMatch(/at least one business/);
  });

  it("checks the password and its confirmation", () => {
    expect(parseNewUser({ ...good, password: "short", confirm: "short" }, [1]).error).toMatch(/at least/);
    expect(parseNewUser({ ...good, password: "my ravi.k pass", confirm: "my ravi.k pass" }, [1]).error).toMatch(/username/);
    expect(parseNewUser({ ...good, confirm: "something else" }, [1]).error).toMatch(/do not match/);
  });
});

describe("parseUserUpdate", () => {
  it("reads the checkbox", () => {
    expect(parseUserUpdate({ name: "Ravi", access_1: "owner", access_2: "staff", active: "on" }, [1, 2])).toEqual({
      value: { name: "Ravi", access: [{ orgId: 1, role: "owner" }, { orgId: 2, role: "staff" }], active: true },
    });
    expect(parseUserUpdate({ name: "Ravi", access_1: "staff" }, [1]).value?.active).toBe(false);
  });
});

describe("password changes", () => {
  it("resets with a confirmed password", () => {
    expect(parsePasswordReset({ password: "new secret 99", confirm: "new secret 99" }, "ravi")).toEqual({ value: "new secret 99" });
    expect(parsePasswordReset({ password: "new secret 99", confirm: "x" }, "ravi").error).toMatch(/match/);
  });

  it("needs the current password and a different new one", () => {
    expect(parsePasswordChange({ password: "new secret 99", confirm: "new secret 99" }, "ravi").error).toMatch(/current/);
    expect(
      parsePasswordChange({ current: "new secret 99", password: "new secret 99", confirm: "new secret 99" }, "ravi").error,
    ).toMatch(/different/);
    expect(
      parsePasswordChange({ current: "old secret 11", password: "new secret 99", confirm: "new secret 99" }, "ravi"),
    ).toEqual({ value: { current: "old secret 11", password: "new secret 99" } });
  });
});

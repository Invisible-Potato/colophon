import { describe, expect, it } from "vitest";
import {
  normalizeUsername,
  validatePassphrase,
  validateSignIn,
  validateSignUp,
  type SignUpInput,
} from "./account";

const valid: SignUpInput = {
  fullName: "Sample Person",
  username: "sample_person",
  email: "person@example.test",
  password: "long-enough-value",
  confirmPassword: "long-enough-value",
};

describe("create account validation", () => {
  it("accepts complete details", () => {
    expect(validateSignUp(valid)).toEqual({});
  });

  it("reports every empty field", () => {
    const errors = validateSignUp({ fullName: " ", username: "", email: "", password: "", confirmPassword: "" });
    expect(Object.keys(errors).sort()).toEqual(["confirmPassword", "email", "fullName", "password", "username"]);
  });

  it.each(["ab", "has space", "dash-name", "x".repeat(31)])("rejects the username %s", (username) => {
    expect(validateSignUp({ ...valid, username }).username).toBeDefined();
  });

  it("treats usernames as lowercase", () => {
    expect(normalizeUsername("  Sample_Person ")).toBe("sample_person");
    expect(validateSignUp({ ...valid, username: "Sample_Person" }).username).toBeUndefined();
  });

  it("requires a long, matching password", () => {
    expect(validateSignUp({ ...valid, password: "short", confirmPassword: "short" }).password).toBeDefined();
    expect(validateSignUp({ ...valid, confirmPassword: "different-value" }).confirmPassword).toBe(
      "The two passwords do not match.",
    );
  });

  it("rejects a malformed email", () => {
    expect(validateSignUp({ ...valid, email: "person@" }).email).toBeDefined();
  });
});

describe("passphrase validation", () => {
  const passphrase = "a long sync phrase";

  it("accepts a matching, acknowledged passphrase", () => {
    expect(validatePassphrase({ passphrase, confirmPassphrase: passphrase, acknowledged: true })).toEqual({});
  });

  it("requires length, a match and the acknowledgement", () => {
    const errors = validatePassphrase({ passphrase: "short", confirmPassphrase: "other", acknowledged: false });
    expect(Object.keys(errors).sort()).toEqual(["acknowledged", "confirmPassphrase", "passphrase"]);
    expect(errors.confirmPassphrase).toBe("The two passphrases do not match.");
  });
});

describe("sign in validation", () => {
  it("needs an email and a password", () => {
    expect(Object.keys(validateSignIn({ email: "", password: "" })).sort()).toEqual(["email", "password"]);
    expect(validateSignIn({ email: "person@example.test", password: "x" })).toEqual({});
  });
});

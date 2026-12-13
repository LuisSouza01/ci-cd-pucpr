import { describe, it, expect } from "vitest";
import { sum, isPalindrome } from "./index";

describe("sum", () => {
  it("adds two positive numbers", () => {
    expect(sum(2, 3)).toBe(5);
  });

  it("handles negative numbers", () => {
    expect(sum(-2, 5)).toBe(3);
  });
});

describe("isPalindrome", () => {
  it("returns true for a palindrome", () => {
    expect(isPalindrome("arara")).toBe(true);
  });

  it("returns false for a non-palindrome", () => {
    expect(isPalindrome("devops")).toBe(false);
  });
});

describe("isPalindrome normalisation", () => {
  it("ignores letter case", () => {
    expect(isPalindrome("Arara")).toBe(true);
    expect(isPalindrome("ArArA")).toBe(true);
    expect(isPalindrome("Radar")).toBe(true);
  });

  it("still rejects a mixed-case non-palindrome", () => {
    expect(isPalindrome("Abc")).toBe(false);
  });

  it("ignores spaces", () => {
    expect(isPalindrome("ame a ema")).toBe(true);
    expect(isPalindrome("a b a")).toBe(true);
    expect(isPalindrome("A base do teto desaba")).toBe(true);
  });

  it("still rejects a spaced non-palindrome", () => {
    expect(isPalindrome("a b c")).toBe(false);
  });

  it("ignores punctuation", () => {
    expect(isPalindrome("Socorram-me, subi no ônibus em Marrocos!")).toBe(true);
    expect(isPalindrome("a,b.a")).toBe(true);
  });

  it("does not let punctuation turn a non-palindrome into one", () => {
    expect(isPalindrome("ab!")).toBe(false);
  });

  it("compares digits", () => {
    expect(isPalindrome("12321")).toBe(true);
    expect(isPalindrome("123")).toBe(false);
  });

  // Known defect, kept on purpose: accented letters are dropped, not
  // compared as their base letter. These tests pin today's behaviour so
  // any change to it is a deliberate, visible decision.
  it("drops accented letters (known defect: \"Anã\" is not seen as a palindrome)", () => {
    expect(isPalindrome("Anã")).toBe(false);
  });

  it("drops accented letters (known defect: \"éa\" is seen as a palindrome)", () => {
    expect(isPalindrome("éa")).toBe(true);
  });

  it("returns true for an empty string", () => {
    expect(isPalindrome("")).toBe(true);
  });

  it("returns true for punctuation only", () => {
    expect(isPalindrome("!?")).toBe(true);
  });
});

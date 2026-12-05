import { btoa } from "abab";

declare const require: any;

const getRandomBytes = (length: number): Uint8Array => {
  const bytes = new Uint8Array(length);
  const globalCrypto =
    (typeof window !== "undefined" && (window as any).crypto) ||
    (typeof global !== "undefined" && (global as any).crypto);

  if (globalCrypto && typeof globalCrypto.getRandomValues === "function") {
    globalCrypto.getRandomValues(bytes);
    return bytes;
  }

  const nodeCrypto = require("crypto");
  return new Uint8Array(nodeCrypto.randomBytes(length));
};

/**
 * Generates a cryptographically random, URL-safe OAuth2 `state` value.
 */
export const generateState = (byteLength: number = 32): string =>
  btoa(String.fromCharCode.apply(null, Array.from(getRandomBytes(byteLength))))!
    .split("=")[0]
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

import { KontistSDKError } from "../errors";

/**
 * Encode a value for use as a single URL path segment.
 * Throws for values that would still alter the resolved path.
 */
export const encodePathSegment = (value: string): string => {
  if (typeof value !== "string" || value === "" || value === "." || value === "..") {
    throw new KontistSDKError({ message: `Invalid path segment: ${value}` });
  }

  return encodeURIComponent(value);
};

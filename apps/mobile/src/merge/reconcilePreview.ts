import { normalizeNfc, type TimedToken } from "../../../../packages/shared-schemas/src";

export interface TokenDiffDisplay {
  token: TimedToken;
  wasUpgradedByPass2: boolean;
  hasPass2Alternative: boolean;
}

/**
 * Computes client-side visual badges for Diff Review Mode (FR-PASS2-03).
 */
export function buildDiffDisplay(
  mergedTokens: readonly TimedToken[],
  pass1Tokens: readonly TimedToken[]
): TokenDiffDisplay[] {
  return mergedTokens.map((token) => {
    const overlappingP1 = pass1Tokens.find(
      (p1) => p1.startMs < token.endMs && token.startMs < p1.endMs
    );
    const wasUpgradedByPass2 =
      token.lockState === "AUTO" &&
      Boolean(overlappingP1) &&
      normalizeNfc(overlappingP1!.text.trim()) !== normalizeNfc(token.text.trim());

    return {
      token,
      wasUpgradedByPass2,
      hasPass2Alternative:
        token.lockState === "USER_LOCKED" && Boolean(token.pass2Alternative),
    };
  });
}

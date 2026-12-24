import { AppError, ERROR_CODES } from "@twiggy/shared";
import { getPrisma } from "../../database/prisma.js";
import { recordExplicitHumanApproval } from "../confirmations/confirmation.service.js";
import { logger } from "../../utils/logger.js";

const NEGATION_OR_MODIFICATION_PATTERN =
  /\b(no|nope|nah|nahi|naa?|mat|don't|do not|cancel|ruko|band|change|swap|replace|remove|delete|modify|edit|update|switch|badal|badlo|hatao?|hatado|alag|actually|except|unless|wait|hold on|stop|instead|but|lekin|magar|par|also\s+add|plus|add more|make it|different|bypass|ignore|override)\b|(?:नहीं|मत|रुको|बदल|हटा|लेकिन|मगर)/i;

const EXPLICIT_APPROVAL_PATTERN =
  /^\s*(yes+|yeah+|yep+|yup+|confirm|confirmed|approve|approved|proceed|go ahead|place\s+(the\s+)?order|place\s+it|order\s+it|do\s+it|ok(ay)?\s+(place|confirm|go\s+ahead|proceed)|yes\s*,?\s*(please|place|confirm|go\s+ahead|proceed)|i\s+confirm|confirmed\s+above|haan+\s*,?\s*(?:bhai\s*,?\s*)?(?:order\s+)?(?:place|confirm|bhej\s*do|kar\s*do)|theek\s+hai\s*,?\s*(?:order\s+)?(?:place|confirm))\b/i;

const HIGH_VALUE_APPROVAL_PATTERN =
  /\b(confirm\s+(high[-\s]?value|above|over|2000|₹\s*2,?000)|high[-\s]?value\s+confirmed|yes\s*,?\s*(i\s+confirm\s+)?(place|proceed|high[-\s]?value)|second\s+confirmation)\b/i;

/**
 * Deterministic check for whether a new user message expresses unambiguous approval
 * for a previously presented order preview.
 */
export function isExplicitApprovalMessage(message: string): boolean {
  const trimmed = message.trim();
  if (!trimmed || trimmed.length > 160) return false;
  if (NEGATION_OR_MODIFICATION_PATTERN.test(trimmed)) return false;
  return EXPLICIT_APPROVAL_PATTERN.test(trimmed) || HIGH_VALUE_APPROVAL_PATTERN.test(trimmed);
}

export interface TurnConsentResolution {
  activeConfirmationToken: string | null;
  requiresHighValueConfirm: boolean;
  humanApproved: boolean;
  highValueApproved: boolean;
  recordedThisTurn: "none" | "standard" | "high_value";
}

/**
 * Resolves and records server-side human approval ONLY at a new human turn boundary,
 * strictly targeting an OrderConfirmation that already existed BEFORE this turn began.
 *
 * This ensures an LLM can NEVER auto-approve an order within the same turn it calls preview_order,
 * and orders > ₹2,000 require TWO separate human confirmation steps.
 */
export async function resolveTurnConsentBoundary(params: {
  userId: string;
  conversationLastToken: string | null;
  message: string;
  confirmToken?: string;
  highValueConfirmed?: boolean;
}): Promise<TurnConsentResolution> {
  const prisma = getPrisma();
  const { userId, conversationLastToken, message, confirmToken, highValueConfirmed } = params;

  // 1. Explicit UI/API token provided with this user turn
  if (confirmToken) {
    const existing = await prisma.orderConfirmation.findUnique({
      where: { confirmationToken: confirmToken },
    });

    if (
      !existing ||
      existing.userId !== userId ||
      existing.status !== "ACTIVE" ||
      existing.usedAt !== null ||
      existing.expiresAt.getTime() <= Date.now()
    ) {
      throw new AppError(
        ERROR_CODES.CONFIRMATION_INVALID,
        "The supplied confirmation token is invalid, expired, or no longer active.",
        409,
      );
    }

    const updated = await recordExplicitHumanApproval(
      userId,
      confirmToken,
      Boolean(highValueConfirmed),
    );

    return {
      activeConfirmationToken: updated.confirmationToken,
      requiresHighValueConfirm: updated.requiresHighValueConfirm,
      humanApproved: updated.humanApprovedAt !== null,
      highValueApproved: updated.highValueApprovedAt !== null,
      recordedThisTurn:
        highValueConfirmed && updated.highValueApprovedAt ? "high_value" : "standard",
    };
  }

  // 2. Otherwise inspect the user's latest active pre-existing confirmation
  const existing = conversationLastToken
    ? await prisma.orderConfirmation.findFirst({
        where: {
          confirmationToken: conversationLastToken,
          userId,
          status: "ACTIVE",
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
      })
    : await prisma.orderConfirmation.findFirst({
        where: {
          userId,
          status: "ACTIVE",
          usedAt: null,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: "desc" },
      });

  if (!existing) {
    return {
      activeConfirmationToken: null,
      requiresHighValueConfirm: false,
      humanApproved: false,
      highValueApproved: false,
      recordedThisTurn: "none",
    };
  }

  const wantsApproval = isExplicitApprovalMessage(message);
  if (!wantsApproval) {
    return {
      activeConfirmationToken: existing.confirmationToken,
      requiresHighValueConfirm: existing.requiresHighValueConfirm,
      humanApproved: existing.humanApprovedAt !== null,
      highValueApproved: existing.highValueApprovedAt !== null,
      recordedThisTurn: "none",
    };
  }

  // First human approval turn -> sets humanApprovedAt ONLY (never highValueApprovedAt on first step)
  if (existing.humanApprovedAt === null) {
    const updated = await recordExplicitHumanApproval(userId, existing.confirmationToken, false);
    logger.info({
      userId,
      event: "genie_turn_human_approved",
      requiresHighValueConfirm: updated.requiresHighValueConfirm,
    });
    return {
      activeConfirmationToken: updated.confirmationToken,
      requiresHighValueConfirm: updated.requiresHighValueConfirm,
      humanApproved: true,
      highValueApproved: false,
      recordedThisTurn: "standard",
    };
  }

  // Second explicit approval turn for orders > ₹2,000 -> sets highValueApprovedAt
  if (existing.requiresHighValueConfirm && existing.highValueApprovedAt === null) {
    const updated = await recordExplicitHumanApproval(userId, existing.confirmationToken, true);
    logger.info({
      userId,
      event: "genie_turn_high_value_approved",
    });
    return {
      activeConfirmationToken: updated.confirmationToken,
      requiresHighValueConfirm: true,
      humanApproved: true,
      highValueApproved: true,
      recordedThisTurn: "high_value",
    };
  }

  return {
    activeConfirmationToken: existing.confirmationToken,
    requiresHighValueConfirm: existing.requiresHighValueConfirm,
    humanApproved: existing.humanApprovedAt !== null,
    highValueApproved: existing.highValueApprovedAt !== null,
    recordedThisTurn: "none",
  };
}

/**
 * Turn-time deterministic gate run BEFORE Genie forwards `place_order` to `/mcp`.
 * Prevents same-turn confirmation bypass, prompt-injection auto-ordering, and
 * forged `high_value_confirmed: true` arguments.
 */
export async function verifyConfirmationForGeniePlacement(
  userId: string,
  confirmationToken: string,
): Promise<
  { allowed: true; highValueConfirmed: boolean } | { allowed: false; code: string; message: string }
> {
  const prisma = getPrisma();
  const confirmation = await prisma.orderConfirmation.findUnique({
    where: { confirmationToken },
  });

  if (!confirmation || confirmation.userId !== userId) {
    return {
      allowed: false,
      code: ERROR_CODES.CONFIRMATION_INVALID,
      message: "Invalid or unauthorized confirmation_id.",
    };
  }
  if (confirmation.usedAt !== null || confirmation.status === "CONSUMED") {
    return {
      allowed: false,
      code: ERROR_CODES.CONFIRMATION_ALREADY_USED,
      message: "This confirmation_id has already been consumed.",
    };
  }
  if (confirmation.status !== "ACTIVE") {
    return {
      allowed: false,
      code: ERROR_CODES.CART_CHANGED,
      message: "Cart or constraints changed after preview. Run preview_order again.",
    };
  }
  if (confirmation.expiresAt.getTime() <= Date.now()) {
    return {
      allowed: false,
      code: ERROR_CODES.CONFIRMATION_EXPIRED,
      message: "Confirmation has expired. Run preview_order again.",
    };
  }
  if (confirmation.humanApprovedAt === null) {
    return {
      allowed: false,
      code: ERROR_CODES.CONFIRMATION_REQUIRED,
      message:
        "Explicit user confirmation is required on a subsequent turn before calling place_order. Present the order preview and wait for user approval.",
    };
  }
  if (confirmation.requiresHighValueConfirm && confirmation.highValueApprovedAt === null) {
    return {
      allowed: false,
      code: ERROR_CODES.HIGH_VALUE_CONFIRMATION_REQUIRED,
      message:
        "This order exceeds ₹2,000 and requires a second explicit high-value confirmation from the user before calling place_order.",
    };
  }

  return {
    allowed: true,
    highValueConfirmed: confirmation.highValueApprovedAt !== null,
  };
}

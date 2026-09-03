import { createHmac, timingSafeEqual } from "node:crypto";

const secret = process.env["SESSION_SECRET"];
const TOKEN_LIFETIME_SECONDS = 8 * 60 * 60;

if (!secret) {
  throw new Error("SESSION_SECRET must be set for Duke item tokens.");
}

export type ItemTokenPayload = {
  detailOid: string;
  unitId?: string;
  menuOid?: string;
  expiresAt: number;
};

const sign = (encodedPayload: string): string =>
  createHmac("sha256", secret).update(encodedPayload).digest("base64url");

const invalidToken = (message: string): Error => {
  const error = new Error(message);
  error.name = "InvalidItemTokenError";
  return error;
};

export const createItemToken = (
  detailOid: string,
  context: { unitId?: string; menuOid?: string },
): string => {
  if (!context.unitId && !context.menuOid) {
    throw new Error("An item token requires a Duke unit or menu context.");
  }
  const payload: ItemTokenPayload = {
    detailOid,
    ...context,
    expiresAt: Math.floor(Date.now() / 1000) + TOKEN_LIFETIME_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${sign(encoded)}`;
};

export const verifyItemToken = (token: string): ItemTokenPayload => {
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) throw invalidToken("A valid Duke item token is required.");
  const expected = Buffer.from(sign(encoded));
  const actual = Buffer.from(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw invalidToken("The Duke item token is invalid.");
  }

  let payload: ItemTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as ItemTokenPayload;
  } catch {
    throw invalidToken("The Duke item token is invalid.");
  }
  if (
    !payload.detailOid ||
    (!payload.unitId && !payload.menuOid) ||
    !Number.isFinite(payload.expiresAt)
  ) {
    throw invalidToken("The Duke item token is invalid.");
  }
  if (payload.expiresAt <= Math.floor(Date.now() / 1000)) {
    throw invalidToken("The Duke item token has expired.");
  }
  return payload;
};
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";
import type { Request, Response } from "express";

const COOKIE_NAME = "duke_owner";
const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 365;
const secret = process.env["SESSION_SECRET"];

if (!secret) {
  throw new Error("SESSION_SECRET must be set for Duke log sessions.");
}

const signatureFor = (ownerId: string): string =>
  createHmac("sha256", secret).update(ownerId).digest("base64url");

const parseCookie = (request: Request): string | undefined => {
  const header = request.headers.cookie ?? "";
  const value = header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`))
    ?.slice(COOKIE_NAME.length + 1);
  if (!value) return undefined;
  const [ownerId, signature] = value.split(".");
  if (!ownerId || !signature) return undefined;
  const expected = signatureFor(ownerId);
  const provided = Buffer.from(signature);
  const actual = Buffer.from(expected);
  if (provided.length !== actual.length || !timingSafeEqual(provided, actual)) return undefined;
  return ownerId;
};

export const ownerIdFor = (request: Request, response: Response): string => {
  const existing = parseCookie(request);
  if (existing) return existing;

  const ownerId = randomUUID();
  response.cookie(COOKIE_NAME, `${ownerId}.${signatureFor(ownerId)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env["NODE_ENV"] === "production",
    maxAge: MAX_AGE_MS,
    path: "/",
  });
  return ownerId;
};
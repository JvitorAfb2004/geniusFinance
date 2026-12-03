import { randomBytes } from "node:crypto";
import { createCookieSessionStorage } from "react-router";

const configuredSecret = process.env.SESSION_SECRET;
if (!configuredSecret && process.env.NODE_ENV === "production") {
  throw new Error("SESSION_SECRET is required when NODE_ENV=production");
}

// Never sign cookies with a known constant: local runs get a random per-process
// secret, so a missing env var cannot become a forgeable production session.
const sessionSecret = configuredSecret ?? randomBytes(32).toString("hex");

export const sessionStorage = createCookieSessionStorage({
  cookie: {
    name: "__session",
    httpOnly: true,
    maxAge: 60 * 60 * 24 * 30, // 30 days
    path: "/",
    sameSite: "lax",
    secrets: [sessionSecret],
    secure: process.env.NODE_ENV === "production",
  },
});

export const { getSession, commitSession, destroySession } = sessionStorage;

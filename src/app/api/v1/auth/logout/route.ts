import { NextResponse } from "next/server";
import { AUTH_COOKIE } from "@/lib/auth-cookie";

/**
 * Clears the session cookie. The JWT itself stays valid until it expires, so
 * a stolen token is still bounded by JWT_EXPIRES_IN; short-lived tokens plus
 * this endpoint are the intended session model.
 */
export async function POST() {
  const response = NextResponse.json({ success: true, message: "Signed out" });
  response.cookies.set(AUTH_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  return response;
}

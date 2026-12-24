import { NextRequest, NextResponse } from "next/server";
import { evalTokenRequestSchema } from "@twiggy/shared";
import { getBackendBaseUrl } from "@/lib/backendUrl";

const SESSION_COOKIE_NAME = "twiggy_session";

/**
 * Mints a fresh isolated evaluator user via `POST /api/eval/token`
 * and stores its bearer JWT strictly inside an HttpOnly cookie.
 */
export async function POST(req: NextRequest) {
  let parsedBody: unknown;
  try {
    parsedBody = await req.json();
  } catch {
    return NextResponse.json(
      { error: { code: "INVALID_INPUT", message: "Invalid JSON payload." } },
      { status: 400 },
    );
  }

  const parsed = evalTokenRequestSchema.safeParse(parsedBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_INPUT",
          message: parsed.error.issues[0]?.message ?? "Invalid evaluator profile parameters.",
        },
      },
      { status: 400 },
    );
  }

  const backendUrl = getBackendBaseUrl();
  let tokenRes: Response;
  try {
    tokenRes = await fetch(`${backendUrl}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "BACKEND_UNAVAILABLE",
          message: "Twiggy backend server is unreachable.",
        },
      },
      { status: 503 },
    );
  }

  const tokenData = (await tokenRes.json()) as {
    token?: string;
    error?: { code?: string; message?: string };
  };
  if (!tokenRes.ok || !tokenData.token) {
    return NextResponse.json(tokenData, { status: tokenRes.status || 400 });
  }

  const meRes = await fetch(`${backendUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${tokenData.token}` },
    cache: "no-store",
  });
  const meData = await meRes.json();

  const res = NextResponse.json(
    {
      ok: true,
      isolatedEvalUser: true,
      ...meData,
    },
    { status: 201 },
  );

  res.cookies.set(SESSION_COOKIE_NAME, tokenData.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 24 * 60 * 60,
  });

  return res;
}

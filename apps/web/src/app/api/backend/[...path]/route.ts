import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { getBackendBaseUrl } from "@/lib/backendUrl";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const SESSION_COOKIE_NAME = "twiggy_session";

async function proxyRequest(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
): Promise<Response> {
  const { path } = await context.params;
  const targetPath = path.map(encodeURIComponent).join("/");
  const targetUrl = `${getBackendBaseUrl()}/api/${targetPath}${req.nextUrl.search}`;

  const cookieStore = await cookies();
  const sessionToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  const headers = new Headers();
  const contentType = req.headers.get("content-type");
  if (contentType) headers.set("content-type", contentType);
  const accept = req.headers.get("accept");
  if (accept) headers.set("accept", accept);
  const incomingAuth = req.headers.get("authorization");
  if (incomingAuth) {
    headers.set("authorization", incomingAuth);
  } else if (sessionToken) {
    headers.set("authorization", `Bearer ${sessionToken}`);
  }
  if (sessionToken) {
    headers.set("cookie", `${SESSION_COOKIE_NAME}=${sessionToken}`);
  }

  const hasBody = req.method !== "GET" && req.method !== "HEAD";
  const bodyBuffer = hasBody ? await req.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
      signal: req.signal,
      cache: "no-store",
    });
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "BACKEND_UNAVAILABLE",
          message: "Twiggy backend server is unreachable. Start apps/server cleanly and try again.",
        },
      },
      { status: 503 },
    );
  }

  const upstreamContentType = upstream.headers.get("content-type") || "";
  if (upstreamContentType.includes("text/event-stream")) {
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  }

  const rawBody = await upstream.text();
  const outHeaders = new Headers();
  if (upstreamContentType) outHeaders.set("Content-Type", upstreamContentType);
  outHeaders.set("Cache-Control", "no-store");

  const res = new NextResponse(rawBody, {
    status: upstream.status,
    headers: outHeaders,
  });

  // Propagate auth cookie lifecycle from backend login/signup/logout into first-party HttpOnly cookie
  const isCookieMintRoute =
    targetPath === "auth/login" ||
    targetPath === "auth/signup" ||
    /^groups\/join\/[^/]+\/guest$/.test(targetPath);

  if (targetPath === "auth/logout" && upstream.ok) {
    res.cookies.delete(SESSION_COOKIE_NAME);
  } else if (isCookieMintRoute && upstream.ok) {
    try {
      const parsed = JSON.parse(rawBody) as { token?: string };
      if (parsed.token) {
        const sanitized = { ...parsed };
        delete sanitized.token;
        const cleanRes = NextResponse.json(sanitized, { status: upstream.status });
        cleanRes.cookies.set(SESSION_COOKIE_NAME, parsed.token, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 7 * 24 * 60 * 60,
        });
        return cleanRes;
      }
    } catch {
      // Leave raw response intact if unparseable
    }
  }

  return res;
}

export async function GET(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}
export async function POST(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}
export async function PATCH(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}
export async function PUT(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}
export async function DELETE(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  return proxyRequest(req, context);
}

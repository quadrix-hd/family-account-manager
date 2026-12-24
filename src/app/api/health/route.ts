import { NextResponse } from "next/server";

/** Public health check for Docker/reverse proxy – reveals nothing about data or configuration. */
export function GET() {
  return NextResponse.json({ status: "ok" });
}

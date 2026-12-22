import { NextResponse } from "next/server";

/** Öffentlicher Healthcheck für Docker/Reverse Proxy – verrät nichts über Daten oder Konfiguration. */
export function GET() {
  return NextResponse.json({ status: "ok" });
}

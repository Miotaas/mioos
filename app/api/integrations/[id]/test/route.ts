import { businessFetch, EmergencyStopError } from "@/lib/governance/emergency-stop";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getConnectorDef } from "@/lib/integrations/connector-catalog";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: slug } = await params;
  const def = getConnectorDef(slug);
  if (!def) {
    return NextResponse.json({ error: "Unknown connector" }, { status: 404 });
  }

  // No env keys needed = always passes (e.g., paper-trading)
  if (def.envKeys.length === 0) {
    await prisma.connectorConfig.upsert({
      where:  { slug },
      update: { status: "local_only", lastTestedAt: new Date(), lastError: null },
      create: { slug, status: "local_only", mode: def.defaultMode, lastTestedAt: new Date() },
    });
    return NextResponse.json({ ok: true, message: "No external connection required. Always available." });
  }

  const missingKeys = def.envKeys.filter(k => !process.env[k]);
  if (missingKeys.length > 0) {
    await prisma.connectorConfig.upsert({
      where:  { slug },
      update: { status: "error", lastError: `Missing env: ${missingKeys.join(", ")}`, lastTestedAt: new Date() },
      create: { slug, status: "error", mode: def.defaultMode, lastError: `Missing env: ${missingKeys.join(", ")}`, lastTestedAt: new Date() },
    });
    return NextResponse.json(
      { ok: false, message: `Missing environment variables: ${missingKeys.join(", ")}` },
      { status: 422 }
    );
  }

  // Credential presence is not proof of provider access.
  if (def.isPlaceholder || !["shopify", "stripe"].includes(slug)) {
    await prisma.connectorConfig.upsert({
      where: { slug },
      update: { status: "configured", maskedHint: null, lastTestedAt: null, lastError: null },
      create: { slug, status: "configured", mode: def.defaultMode },
    });
    return NextResponse.json({ ok: false, message: "Configuration present; provider connectivity has not been verified." });
  }

  // Real connectivity tests for implemented connectors
  try {
    let testResult: string;

    switch (slug) {
      case "shopify": {
        const domain = process.env.SHOPIFY_STORE_DOMAIN!;
        if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(domain)) {
          throw new Error("Shopify domain must be a myshopify.com store hostname.");
        }
        const token  = process.env.SHOPIFY_ACCESS_TOKEN!;
        const res = await businessFetch(`https://${domain}/admin/api/2024-01/shop.json`, {
          headers: { "X-Shopify-Access-Token": token },
          signal:  AbortSignal.timeout(5000),
          redirect: "error",
        });
        if (!res.ok) throw new Error(`Shopify API returned ${res.status}`);
        testResult = "Shopify store connected.";
        break;
      }
      case "stripe": {
        const res = await businessFetch("https://api.stripe.com/v1/balance", {
          headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
          signal:  AbortSignal.timeout(5000),
          redirect: "error",
        });
        if (!res.ok) throw new Error(`Stripe API returned ${res.status}`);
        testResult = "Stripe account accessible.";
        break;
      }
      default:
        throw new Error("No provider probe implemented.");
    }

    await prisma.connectorConfig.upsert({
      where:  { slug },
      update: { status: "verified_read", maskedHint: null, lastTestedAt: new Date(), lastError: null },
      create: { slug, status: "verified_read", mode: def.defaultMode, maskedHint: null, lastTestedAt: new Date() },
    });

    return NextResponse.json({ ok: true, message: testResult });
  } catch (err) {
    if (err instanceof EmergencyStopError) return NextResponse.json({ ok: false, message: err.message }, { status: 423 });
    const message = "Provider read test failed. Check configuration and network access.";
    await prisma.connectorConfig.upsert({
      where:  { slug },
      update: { status: "error", lastError: message, lastTestedAt: new Date() },
      create: { slug, status: "error", mode: def.defaultMode, lastError: message, lastTestedAt: new Date() },
    });
    return NextResponse.json({ ok: false, message }, { status: 502 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { validateUserLicense } from "@/lib/pentaforgeLicense";

const JWT_SECRET = process.env.JWT_SECRET || "goldbill_secret_change_in_production";

/**
 * Reads the auth_token JWT cookie from a request and returns the user's _id string.
 * Returns null if the token is missing or invalid.
 */
export function getAuthUserId(req: NextRequest): string | null {
    try {
        const token = req.cookies.get("auth_token")?.value;
        if (!token) return null;
        const decoded = jwt.verify(token, JWT_SECRET) as { id: string };
        return decoded.id ?? null;
    } catch {
        return null;
    }
}

export async function requireActiveAuthUser(
    req: NextRequest
): Promise<{ userId: string } | { error: NextResponse }> {
    const userId = getAuthUserId(req);
    if (!userId) {
        return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const license = await validateUserLicense(userId);
    if (!license.valid) {
        return {
            error: NextResponse.json(
                {
                    error: "Account temporarily suspended due to pending annual maintenance.",
                    code: "LICENSE_SUSPENDED",
                    licenseStatus: license.status,
                },
                { status: 402 }
            ),
        };
    }
    return { userId };
}

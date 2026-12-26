import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { connectDB } from "@/lib/mongoose";
import User from "@/models/User";
import bcrypt from "bcryptjs";
import { clearLicenseCache } from "@/lib/pentaforgeLicense";

const DEV_SECRET = process.env.DEV_SECRET;
const LICENSE_KEY_RE = /^PF-[A-Za-z0-9_-]{43}$/;

function checkSecret(req: NextRequest): boolean {
    const secret = req.headers.get("x-dev-secret") || "";
    return !!DEV_SECRET && secret === DEV_SECRET;
}

// GET — list all users (masked passwords)
export async function GET(req: NextRequest) {
    if (!checkSecret(req)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    try {
        await connectDB();
        const users = await User.find({}).lean();
        return NextResponse.json(
            users.map((u) => ({
                id: u._id.toString(),
                email: u.email,
                username: u.username,
                phone: u.phone ?? null,
                createdAt: u.createdAt,
                hasResetPending: !!u.resetOtp,
                hasLicenseKey: !!u.pentaforgeLicenseKey,
                licenseKeySuffix: u.pentaforgeLicenseKey ? u.pentaforgeLicenseKey.slice(-6) : null,
                installationId: u.pentaforgeInstallationId ?? null,
            }))
        );
    } catch (err) {
        console.error(err);
        return NextResponse.json({ error: "Failed" }, { status: 500 });
    }
}

// POST — reset any user's password directly
export async function POST(req: NextRequest) {
    if (!checkSecret(req)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    try {
        await connectDB();
        const { email, newPassword } = await req.json();

        if (!email || !newPassword) {
            return NextResponse.json({ error: "email and newPassword required" }, { status: 400 });
        }
        if (newPassword.length < 6) {
            return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
        }

        const user = await User.findOne({ email: email.toLowerCase().trim() });
        if (!user) {
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        const hashed = await bcrypt.hash(newPassword, 12);
        user.password = hashed;
        user.resetOtp = undefined;
        user.resetOtpExpiry = undefined;
        await user.save();

        return NextResponse.json({ success: true, message: `Password for ${user.email} has been reset.` });
    } catch (err) {
        console.error(err);
        return NextResponse.json({ error: "Failed" }, { status: 500 });
    }
}

// PUT — create a new user directly (dev onboarding)
export async function PUT(req: NextRequest) {
    if (!checkSecret(req)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    try {
        await connectDB();
        const { email, username, password, phone, licenseKey } = await req.json();

        if (!email || !username || !password) {
            return NextResponse.json({ error: "email, username and password are required" }, { status: 400 });
        }
        if (password.length < 8) {
            return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
        }

        const trimmedKey = typeof licenseKey === "string" ? licenseKey.trim() : "";
        if (trimmedKey && !LICENSE_KEY_RE.test(trimmedKey)) {
            return NextResponse.json({ error: "Invalid PentaForge license key format" }, { status: 400 });
        }

        const existingEmail = await User.findOne({ email: email.toLowerCase().trim() });
        if (existingEmail) {
            return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
        }

        const existingUsername = await User.findOne({ username: username.trim() });
        if (existingUsername) {
            return NextResponse.json({ error: "Username is already taken" }, { status: 409 });
        }

        const hashed = await bcrypt.hash(password, 12);
        const user = await User.create({
            email: email.toLowerCase().trim(),
            username: username.trim(),
            password: hashed,
            ...(typeof phone === "string" && phone.trim() ? { phone: phone.trim() } : {}),
            ...(trimmedKey ? { pentaforgeLicenseKey: trimmedKey } : {}),
            pentaforgeInstallationId: crypto.randomUUID(),
        });

        return NextResponse.json({ success: true, message: `User ${user.email} created.` });
    } catch (err) {
        console.error(err);
        return NextResponse.json({ error: "Failed" }, { status: 500 });
    }
}

// PATCH — bind or clear a user's PentaForge license key
export async function PATCH(req: NextRequest) {
    if (!checkSecret(req)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    try {
        await connectDB();
        const { email, licenseKey } = await req.json();
        if (!email) {
            return NextResponse.json({ error: "email is required" }, { status: 400 });
        }

        const trimmedKey = typeof licenseKey === "string" ? licenseKey.trim() : "";
        if (trimmedKey && !LICENSE_KEY_RE.test(trimmedKey)) {
            return NextResponse.json({ error: "Invalid PentaForge license key format (must start with PF-)" }, { status: 400 });
        }

        const user = await User.findOne({ email: email.toLowerCase().trim() });
        if (!user) {
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        const prevKey = user.pentaforgeLicenseKey;
        if (trimmedKey) {
            user.pentaforgeLicenseKey = trimmedKey;
            if (!user.pentaforgeInstallationId) {
                user.pentaforgeInstallationId = crypto.randomUUID();
            }
        } else {
            user.pentaforgeLicenseKey = undefined;
        }
        await user.save();

        if (prevKey) clearLicenseCache(prevKey);
        if (trimmedKey) clearLicenseCache(trimmedKey);

        return NextResponse.json({
            success: true,
            licenseKeySuffix: trimmedKey ? trimmedKey.slice(-6) : null,
        });
    } catch (err) {
        console.error(err);
        return NextResponse.json({ error: "Failed" }, { status: 500 });
    }
}

// DELETE — delete a user (use with caution)
export async function DELETE(req: NextRequest) {
    if (!checkSecret(req)) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    try {
        await connectDB();
        const { email } = await req.json();
        if (!email) {
            return NextResponse.json({ error: "email required" }, { status: 400 });
        }
        await User.deleteOne({ email: email.toLowerCase().trim() });
        return NextResponse.json({ success: true, message: `User ${email} deleted.` });
    } catch (err) {
        console.error(err);
        return NextResponse.json({ error: "Failed" }, { status: 500 });
    }
}

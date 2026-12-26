import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongoose";
import ProfileModel from "@/models/Profile";
import { requireActiveAuthUser } from "@/lib/authHelper";

type LeanProfile = {
    _id: { toString(): string };
    userId: string;
    businessName: string;
    ownerName: string;
    phone: string;
    email: string;
    address: string;
    city: string;
    gstNo: string;
    logo?: string;
    updatedAt?: Date;
};

function toResponse(p: LeanProfile) {
    return {
        id: p._id.toString(),
        business_name: p.businessName,
        owner_name: p.ownerName,
        phone: p.phone,
        email: p.email,
        address: p.address,
        city: p.city,
        gst_no: p.gstNo,
        logo: p.logo || "",
        updated_at: p.updatedAt,
    };
}

export async function GET(req: NextRequest) {
    const auth = await requireActiveAuthUser(req);
    if ("error" in auth) return auth.error;
    const { userId } = auth;
    try {
        await connectDB();
        const profile = await ProfileModel.findOne({ userId }).lean() as LeanProfile | null;
        if (!profile) return NextResponse.json(null);
        return NextResponse.json(toResponse(profile));
    } catch (err) {
        console.error(err);
        return NextResponse.json({ error: "Failed" }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    const auth = await requireActiveAuthUser(req);
    if ("error" in auth) return auth.error;
    const { userId } = auth;
    try {
        await connectDB();
        const data = await req.json();

        const profile = await ProfileModel.findOneAndUpdate(
            { userId },
            {
                userId,
                businessName: data.business_name,
                ownerName: data.owner_name,
                phone: data.phone,
                email: data.email,
                address: data.address,
                city: data.city,
                gstNo: data.gst_no,
                ...(typeof data.logo === "string" ? { logo: data.logo } : {}),
            },
            { upsert: true, new: true }
        ).lean() as LeanProfile | null;

        if (!profile) return NextResponse.json({ error: "Failed" }, { status: 500 });
        return NextResponse.json(toResponse(profile));
    } catch (err) {
        console.error(err);
        return NextResponse.json({ error: "Failed" }, { status: 500 });
    }
}

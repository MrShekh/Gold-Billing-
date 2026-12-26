import { NextRequest, NextResponse } from "next/server";
import { connectDB } from "@/lib/mongoose";
import CustomerBalanceModel from "@/models/CustomerBalance";
import { requireActiveAuthUser } from "@/lib/authHelper";

export async function GET(req: NextRequest) {
    const auth = await requireActiveAuthUser(req);
    if ("error" in auth) return auth.error;
    const { userId } = auth;
    try {
        await connectDB();
        const { searchParams } = new URL(req.url);
        const customerId = searchParams.get("customerId");

        if (customerId) {
            const bal = await CustomerBalanceModel.findOne({ userId, customerId }).lean();
            if (!bal) return NextResponse.json(null);
            return NextResponse.json({
                id: (bal._id as { toString(): string }).toString(),
                customer_id: bal.customerId,
                fine_gold_balance: bal.fineGoldBalance,
                cash_balance: bal.cashBalance,
                updated_at: bal.updatedAt,
            });
        }

        const all = await CustomerBalanceModel.find({ userId }).lean();
        return NextResponse.json(all.map(b => ({
            id: (b._id as { toString(): string }).toString(),
            customer_id: b.customerId,
            fine_gold_balance: b.fineGoldBalance,
            cash_balance: b.cashBalance,
            updated_at: b.updatedAt,
        })));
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
        const { customerId, paidFineGold, paidCash } = await req.json();
        const prev = await CustomerBalanceModel.findOne({ userId, customerId });
        const newFineGold = Number(((prev?.fineGoldBalance ?? 0) - (paidFineGold || 0)).toFixed(3));
        const newCash = Number(((prev?.cashBalance ?? 0) - (paidCash || 0)).toFixed(2));

        await CustomerBalanceModel.findOneAndUpdate(
            { userId, customerId },
            {
                userId,
                fineGoldBalance: newFineGold,
                cashBalance: newCash,
                settledGold: Number(((prev?.settledGold ?? 0) + (paidFineGold || 0)).toFixed(3)),
                settledCash: Number(((prev?.settledCash ?? 0) + (paidCash || 0)).toFixed(2)),
            },
            { upsert: true, new: true }
        );
        return NextResponse.json({ success: true });
    } catch (err) {
        console.error(err);
        return NextResponse.json({ error: "Failed" }, { status: 500 });
    }
}

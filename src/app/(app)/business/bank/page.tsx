import type { Metadata } from "next";
import { Suspense } from "@/components/layout/reveal";

import { BankForm } from "@/components/business/business-forms";
import { BusinessPage } from "@/components/business/business-page";
import { Skeleton } from "@/components/ui/skeleton";
import { getBusiness } from "@/server/settings";

export const metadata: Metadata = { title: "Bank and UPI" };

async function Form() {
  return <BankForm b={await getBusiness()} />;
}

export default function BankPage() {
  return (
    <BusinessPage title="Bank and UPI" note="Printed at the bottom of bills, with a QR code customers can scan to pay.">
      <Suspense fallback={<Skeleton className="h-40 rounded-3xl" />}>
        <Form />
      </Suspense>
    </BusinessPage>
  );
}

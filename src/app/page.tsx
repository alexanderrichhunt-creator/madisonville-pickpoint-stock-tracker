import { auth } from "@/auth";
import { StaffSignIn } from "@/components/auth/staff-sign-in";
import { InventoryHome } from "@/components/inventory/inventory-home";

export const dynamic = "force-dynamic";

export default async function Page() {
  try {
    const session = await auth();
    if (session?.user?.isStaff === true || session?.user?.isAdmin === true) {
      return <InventoryHome />;
    }
  } catch {
    console.error("Session check failed");
  }

  return <StaffSignIn />;
}

"use client";

import { useRouter } from "next/navigation";
import { Lock, LockOpen, LogOut, Pill } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useInventoryStore } from "@/hooks/use-inventory-store";
import { LoginDialog } from "@/components/admin/login-dialog";
import { AdminMenu } from "@/components/admin/admin-menu";

export function Header() {
  const router = useRouter();
  const { isAuthenticatedAdmin, isStaff, currentUser, dataAsOfLabel, logout } = useInventoryStore();

  return (
    <header className="border-b bg-card shadow-sm">
      <div className="app-shell flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Pill className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
              Madisonville PickPoint Stock Tracker
            </h1>
            <p className="text-sm text-muted-foreground">
              Data as of {dataAsOfLabel}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAuthenticatedAdmin ? (
            <Badge variant="secondary" className="gap-1">
              <LockOpen className="h-3 w-3" aria-hidden="true" />
              Admin
            </Badge>
          ) : (
            <Badge variant="secondary" className="gap-1">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Staff
            </Badge>
          )}
          {currentUser?.name && (
            <span className="hidden text-sm text-muted-foreground sm:inline">
              {currentUser.name}
            </span>
          )}
          {isAuthenticatedAdmin && <AdminMenu />}
          {!isAuthenticatedAdmin && <LoginDialog />}
          {isStaff && (
            <Button
              variant="outline"
              size="sm"
              onClick={async () => {
                await logout();
                router.refresh();
              }}
              aria-label="Log out"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Logout
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}

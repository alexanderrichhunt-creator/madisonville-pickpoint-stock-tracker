"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Pill } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Footer } from "@/components/layout/footer";

export function StaffSignIn() {
  const router = useRouter();
  const [username, setUsername] = useState("staff");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsLoading(true);
    setError("");
    try {
      const result = await signIn("credentials", {
        username: username.trim(),
        password,
        redirect: false,
      });
      if (result?.error || !result?.ok) {
        setError("Sign-in failed. Check the username and password.");
        setIsLoading(false);
        return;
      }
      setPassword("");
      router.refresh();
    } catch {
      setError("Sign-in failed. Try again.");
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <main className="app-shell flex flex-1 items-center justify-center py-10">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-md space-y-6 rounded-lg border bg-card p-6 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Pill className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                Madisonville PickPoint Stock Tracker
              </h1>
              <p className="text-sm text-muted-foreground">
                Sign in to view the cabinet inventory.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="staff-username">Username</Label>
            <Input
              id="staff-username"
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="staff-password">Password</Label>
            <Input
              id="staff-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Clinic staff use the shared staff account. Administrators use the admin account.
          </p>
          {error && (
            <p className="text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={isLoading || !password}>
            {isLoading ? "Signing in..." : "Sign in"}
          </Button>
        </form>
      </main>
      <Footer />
    </div>
  );
}

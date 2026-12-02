"use client";

import { signOut as webSignOut } from "next-auth/react";

export async function signOut() {
  const bridge = window.vidyasarthiDesktop;
  if (bridge) {
    const result = await bridge.disconnect();
    if (!result.ok) throw new Error(result.error);
    return;
  }
  await webSignOut({ redirectTo: "/" });
}

import React, { createContext, useContext, useEffect, useState } from "react";
import * as session from "./session";

type Status = "loading" | "signedIn" | "signedOut";
type Value = { status: Status; signOutReason?: string };

const Ctx = createContext<Value>({ status: "loading" });

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [value, setValue] = useState<Value>({ status: "loading" });

  useEffect(() => {
    const unsub = session.subscribe((e) =>
      setValue(e.type === "signedIn" ? { status: "signedIn" } : { status: "signedOut", signOutReason: e.reason }),
    );
    session.restore().then((s) => setValue((v) => (v.status === "loading" ? { status: s } : v)));
    return unsub;
  }, []);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);
